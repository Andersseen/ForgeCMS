import { defineCollection, defineField } from '@forge-cms/core';
import { defineUsersCollection } from '@forge-cms/auth';
import { services } from './services';

const media = defineCollection({
  slug: 'media',
  upload: true,
  admin: { useAsTitle: 'filename', defaultColumns: ['filename', 'contentType'] },
  fields: {
    filename: defineField.text({ required: true }),
    url: defineField.text({ required: true }),
    contentType: defineField.text(),
    filesize: defineField.number(),
    alt: defineField.text()
  }
});

export const posts = defineCollection({
  slug: 'journal',
  drafts: true,
  fields: { title: defineField.text({ required: true }), body: defineField.richtext() }
});

export const collections = [services, posts, media, defineUsersCollection()];
