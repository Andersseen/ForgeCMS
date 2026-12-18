import { defineUsersCollection } from '@forge-cms/auth';
import { defineCollection, defineField } from '@forge-cms/core';

export const users = defineUsersCollection();

// Public read; writes need an editor (the router's default `writeRoles`).
export const prices = defineCollection({
  slug: 'prices',
  fields: {
    nombre: defineField.text({ required: true }),
    // Free text on purpose: "Consultar", "Desde 45 €", "17/14 €".
    precio: defineField.text(),
    position: defineField.number()
  },
  access: { read: () => true }
});

export const collections = [users, prices];
