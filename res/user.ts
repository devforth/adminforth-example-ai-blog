import AdminForth, { AdminForthDataTypes } from 'adminforth';
import { randomUUID } from 'crypto';
import UploadPlugin from '@adminforth/upload';
import AdminForthAdapterS3Storage from '@adminforth/storage-adapter-amazon-s3';
import ImageGenerationAdapterOpenAI from '@adminforth/image-generation-adapter-openai';

const blockDemoUsers = async ({ record, adminUser, resource }) => {
  console.log('adminUser', adminUser.dbUser);
  if (adminUser.dbUser.email.includes('demo')) {
    return { ok: false, error: "You can't do this as demo@adminforth.dev" }
  }
  return { ok: true };
}

export default {
  dataSource: 'maindb',
  table: 'user',
  label: 'Users',
  recordLabel: (r: any) => `👤 ${r.email}`,
  columns: [
    {
      name: 'id',
      primaryKey: true,
      fillOnCreate: () => randomUUID(),
      showIn: { edit: false, create: false },
    },
    {
      name: 'email',
      required: true,
      isUnique: true,
      enforceLowerCase: true,
      validation: [
        AdminForth.Utils.EMAIL_VALIDATOR,
      ],
      type: AdminForthDataTypes.STRING,
    },
    {
      name: 'createdAt',
      type: AdminForthDataTypes.DATETIME,
      showIn: { edit: false, create: false },
      fillOnCreate: () => (new Date()).toISOString(),
    },
    {
      name: 'password',
      virtual: true,
      required: { create: true },
      editingNote: { edit: 'Leave empty to keep password unchanged' },
      type: AdminForthDataTypes.STRING,
      showIn: { all: false, create: true, edit: true },
      masked: true,
    },
    { name: 'passwordHash', backendOnly: true, showIn: { all: false } },
    { 
      name: 'publicName',
      type: AdminForthDataTypes.STRING,
    },
    { name: 'avatar' },
  ],
  hooks: {
    create: {
      beforeSave: [
        blockDemoUsers,
        async ({ record, adminUser, resource }) => {
            record.passwordHash = await AdminForth.Utils.generatePasswordHash(record.password);
            return { ok: true };
        }
      ],
    },
    edit: {
      beforeSave: [
        blockDemoUsers,
        async ({ updates }) => {
            if (updates.password) {
                updates.passwordHash = await AdminForth.Utils.generatePasswordHash(updates.password);
            }
            return { ok: true }
        },
      ]
    },
    delete: {
      beforeSave: blockDemoUsers,
    },
  },
  plugins: [
    new UploadPlugin({
      pathColumnName: 'avatar',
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
      ) => `user-avatars/${new Date().getFullYear()}/${randomUUID()}/${originalFilename}.${originalExtension}`,
      generation: {
        countToGenerate: 2,
        adapter: new ImageGenerationAdapterOpenAI({
          openAiApiKey: process.env.OPENAI_API_KEY as string,
        }),
        outputSize: '1024x1024',
        rateLimit: {
          limit: '5/2d', // up to 10 times per 2 days
          errorMessage: 'For demo purposes, you can only generate 10 images per 2 days.',
        }
      },
    }),
  ],
}