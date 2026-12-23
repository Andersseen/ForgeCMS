import { defineBlock, defineCollection, defineField } from '@forge-cms/core';
import { defineUsersCollection } from '@forge-cms/auth';

/**
 * The whole content model for this readiness fixture (spec 055): users + posts (+ one small `media` upload collection, spec 083), one relation
 * (`post.author -> users`), drafts, and role-gated writes — deliberately nothing more. Every
 * primitive here is a public `@forge-cms/*` export; nothing is copied from an internal collection.
 */
export const users = defineUsersCollection();

export const posts = defineCollection({
  slug: 'posts',
  drafts: true,
  admin: {
    useAsTitle: 'title',
    defaultColumns: ['title', 'author']
  },
  fields: {
    title: defineField.text({ required: true }),
    slug: defineField.slug({
      required: true,
      unique: true,
      autoGenerate: true,
      sourceField: 'title'
    }),
    // Spec 119: the official editor may insert images from `media` (references, never URLs).
    body: defineField.richtext({ media: { collection: 'media' } }),
    author: defineField.relation({ collection: 'users', required: true })
  },
  access: {
    read: () => true,
    create: ({ user }) => user?.role === 'admin' || user?.role === 'editor',
    update: ({ user }) => user?.role === 'admin' || user?.role === 'editor',
    delete: ({ user }) => user?.role === 'admin'
  }
});

/**
 * Portable files (spec 083, roadmap 0.10 P02): the one upload-enabled collection, kept to the minimum
 * that proves the durable-file journey. `visibility` is the whole access model — staff read every row,
 * everyone else only `public` ones — so `handleFile` has both a public and a protected file to serve.
 * Writes are staff-only.
 */
const isStaff = (user: { role?: string } | null) =>
  user?.role === 'admin' || user?.role === 'editor';

export const media = defineCollection({
  slug: 'media',
  upload: true,
  admin: {
    useAsTitle: 'filename',
    defaultColumns: ['filename', 'contentType', 'visibility']
  },
  fields: {
    filename: defineField.text({ required: true }),
    url: defineField.text({ required: true }),
    contentType: defineField.text(),
    filesize: defineField.number(),
    alt: defineField.text(),
    visibility: defineField.select({ options: ['public', 'private'], defaultValue: 'public' })
  },
  access: {
    read: ({ user }) => (isStaff(user) ? true : { visibility: { eq: 'public' } }),
    create: ({ user }) => isStaff(user),
    update: ({ user }) => isStaff(user),
    delete: ({ user }) => user?.role === 'admin'
  }
});

const hero = defineBlock({
  slug: 'hero',
  fields: {
    title: defineField.text({ required: true }),
    align: defineField.select({ options: ['left', 'center'] })
  }
});
const gallery = defineBlock({
  slug: 'gallery',
  fields: {
    images: defineField.array({
      required: true,
      fields: { url: defineField.text({ required: true }), caption: defineField.text() }
    })
  }
});
const quote = defineBlock({
  slug: 'quote',
  fields: { text: defineField.textarea({ required: true }), author: defineField.text() }
});

/** Structured, translated content (spec 121): every new shape in one realistic article. */
export const articles = defineCollection({
  slug: 'articles',
  drafts: true,
  versions: true,
  locales: ['en', 'es'],
  admin: { useAsTitle: 'headline', defaultColumns: ['headline', 'body', 'price'] },
  fields: {
    headline: defineField.text({ required: true, localized: true }),
    body: defineField.richtext({ localized: true, media: { collection: 'media' } }),
    seo: defineField.group({
      fields: {
        title: defineField.text({ label: 'SEO title', localized: true }),
        description: defineField.textarea({ label: 'SEO description', localized: true }),
        noIndex: defineField.boolean()
      }
    }),
    layout: defineField.blocks({ blocks: [hero, gallery, quote] }),
    price: defineField.decimal({ scale: 2, min: '0', max: '99999.99', currency: 'EUR' }),
    // References stay at the top level: inside a block nothing could enforce them (spec 064).
    cover: defineField.upload({ collection: 'media' }),
    author: defineField.relation({ collection: 'users' })
  },
  ...(posts.access && { access: posts.access })
});

export const collections = [users, posts, media, articles];
