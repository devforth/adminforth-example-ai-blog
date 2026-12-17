import { AdminUser, AdminForthDataTypes } from 'adminforth';
import { randomUUID } from 'crypto';
import UploadPlugin from '@adminforth/upload';
import RichEditorPlugin from '@adminforth/rich-editor';
import TextCompletePlugin from '@adminforth/text-complete';
import AdminForthAdapterS3Storage from '@adminforth/storage-adapter-amazon-s3';
import ImageGenerationAdapterOpenAI from '@adminforth/image-generation-adapter-openai';
import CompletionAdapterOpenAIResponses from '@adminforth/completion-adapter-openai-responses';
import slugify from 'slugify';


const blockDemoUsers = async ({ record, adminUser, resource }) => {
  if (adminUser.dbUser.email.includes('demo')) {
    return { ok: false, error: "You can't do this as demo@adminforth.dev" }
  }
  return { ok: true };
}

export default {
  table: 'post',
  dataSource: 'maindb',
  label: 'Posts',
  recordLabel: (r: any) => `📝 ${r.title}`,
  columns: [
    {
      name: 'id',
      primaryKey: true,
      fillOnCreate: () => randomUUID(),
      showIn: { list: false, edit: false, create: false },
    },
    {
      name: 'title',
      required: true,
      showIn: { all: true },
      maxLength: 255,
      minLength: 3,
      type: AdminForthDataTypes.STRING,
    },
    {
      name: 'picture',
      showIn: { all: true },
    },
    {
      name: 'slug',
      showIn: { list: false, edit: false, create: false },
    },
    {
      name: 'content',
      showIn: { list: false },
      type: AdminForthDataTypes.TEXT,
      components: {
        show: '@/renderers/RichText.vue',
      },
    },
    {
      name: 'createdAt',
      showIn: { edit: false, create: false },
      fillOnCreate: () => (new Date()).toISOString(),
    },
    {
      name: 'published',
      required: true,
    },
    {
      name: 'authorId',
      foreignResource: {
        resourceId: 'user',
      },
      showIn: { list: false, edit: false, create: false },
      fillOnCreate: ({ adminUser }: { adminUser: AdminUser }) => {
        return adminUser.dbUser.id;
      }
    }
  ],
  hooks: {
    create: {
      beforeSave: [
        blockDemoUsers,
        async ({ record, adminUser }: { record: any, adminUser: AdminUser }) => {
          record.slug = slugify(record.title, { lower: true });
          return { ok: true };
        },
      ]
    },
    edit: {
      beforeSave: [
        blockDemoUsers,
        async ({ updates }: { updates: any }) => {
          if (updates.title) {
            updates.slug = slugify(updates.title, { lower: true });
          }
          return { ok: true };
        },
      ]
    },
    delete: {
      beforeSave: blockDemoUsers,
    },
  },
  plugins: [
    new UploadPlugin({
      pathColumnName: 'picture',
      storageAdapter: new AdminForthAdapterS3Storage({
        bucket: process.env.AWS_S3_BUCKET as string,
        region: process.env.AWS_S3_REGION as string,
        accessKeyId: process.env.AWS_ACCESS_KEY_ID as string,
        secretAccessKey: process.env.AWS_SECRET_ACCESS_KEY as string,
        s3ACL: 'public-read', // ACL which will be set to uploaded file
        strictContentType: true,
      }),
      allowedFileExtensions: ['jpg', 'jpeg', 'png', 'gif', 'webm','webp'],
      maxFileSize: 1024 * 1024 * 20, // 20MB
      filePath: (
        { originalFilename, originalExtension }: {originalFilename: string, originalExtension: string }
      ) => `post-previews/${new Date().getFullYear()}/${randomUUID()}/${originalFilename}.${originalExtension}`,
      generation: {
        countToGenerate: 2,
        adapter: new ImageGenerationAdapterOpenAI({
          openAiApiKey: process.env.OPENAI_API_KEY as string,
        }),
        outputSize: '1536x1024',
        generationPrompt: 'Generate a picture for a blog post titled "{{title}}"',
        rateLimit: {
          limit: '5/2d', // up to 10 times per 2 days
          errorMessage: 'For demo purposes, you can only generate 10 images per 2 days.',
        }
      },
    }),
    new RichEditorPlugin({
      htmlFieldName: 'content',
      completion: {
        adapter: new CompletionAdapterOpenAIResponses({
          openAiApiKey: process.env.OPENAI_API_KEY as string,
        }),
        expert: {
          debounceTime: 250,
        },
        rateLimit: {
          limit: '100/1d',
        }
      }, 
      attachments: {
        attachmentResource: 'contentImage',
        attachmentFieldName: 'img',
        attachmentRecordIdFieldName: 'postId',
        attachmentResourceIdFieldName: 'resourceId',
      },
    }),
    new TextCompletePlugin({
      fieldName: 'title',
      adapter: new CompletionAdapterOpenAIResponses({
        openAiApiKey: process.env.OPENAI_API_KEY as string,
      }),
      expert: {
        debounceTime: 250,
      },
      rateLimit: {
        limit: '100/1d',
      }
    }),
  ]
}
