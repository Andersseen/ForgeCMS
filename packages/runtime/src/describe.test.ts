import { describe, expect, it } from 'vitest';
import { defineCollection, defineField } from '@forge-cms/core';
import { describeCollection, describeCollections } from './describe.js';

describe('describeCollection', () => {
  it('omits fields that no role can read or write (spec 090 R03 finding)', () => {
    const users = defineCollection({
      slug: 'users',
      fields: {
        email: defineField.email({ required: true }),
        passwordHash: defineField.text({ access: { read: [], write: [] } }),
        readOnlyForAdmin: defineField.text({ access: { read: ['admin'], write: [] } }),
        writeOnly: defineField.text({ access: { read: [], write: ['admin'] } })
      }
    });

    expect(describeCollection(users).fieldDefinitions.map((f) => f.name)).toEqual([
      'email',
      'readOnlyForAdmin',
      'writeOnly'
    ]);
  });

  it('humanises the slug and derives a default description when admin metadata is absent', () => {
    const posts = defineCollection({
      slug: 'service_categories',
      fields: { title: defineField.text({ required: true }) }
    });

    const description = describeCollection(posts);

    expect(description.name).toBe('Service categories');
    expect(description.description).toBe('Content collection for service_categories');
    expect(description.useAsTitle).toBeUndefined();
    expect(description.defaultColumns).toBeUndefined();
  });

  it('prefers admin.label/description/useAsTitle/defaultColumns when set', () => {
    const posts = defineCollection({
      slug: 'posts',
      fields: {
        title: defineField.text({ required: true }),
        excerpt: defineField.textarea()
      },
      admin: {
        label: 'Blog posts',
        description: 'Long-form articles',
        useAsTitle: 'title',
        defaultColumns: ['title', 'excerpt']
      }
    });

    const description = describeCollection(posts);

    expect(description.name).toBe('Blog posts');
    expect(description.description).toBe('Long-form articles');
    expect(description.useAsTitle).toBe('title');
    expect(description.defaultColumns).toEqual(['title', 'excerpt']);
  });

  it('omits defaultColumns when the array is empty', () => {
    const posts = defineCollection({
      slug: 'posts',
      fields: { title: defineField.text({ required: true }) },
      admin: { defaultColumns: [] }
    });

    expect(describeCollection(posts).defaultColumns).toBeUndefined();
  });

  it('exposes withTime for date-time fields only', () => {
    const events = defineCollection({
      slug: 'events',
      fields: {
        day: defineField.date(),
        startsAt: defineField.date({ withTime: true }),
        endsAt: defineField.date({ withTime: false })
      }
    });

    const [day, startsAt, endsAt] = describeCollection(events).fieldDefinitions;
    expect(day).not.toHaveProperty('withTime');
    expect(startsAt?.withTime).toBe(true);
    expect(endsAt).not.toHaveProperty('withTime');
  });
});

describe('array layout hint (spec 113)', () => {
  it('describes an opt-in compact array and omits the key otherwise', () => {
    const [meta] = describeCollections([
      defineCollection({
        slug: 'prices',
        fields: {
          compact: defineField.array({
            fields: { label: defineField.text() },
            admin: { layout: 'compact' }
          }),
          plain: defineField.array({ fields: { label: defineField.text() } }),
          explicitDefault: defineField.array({
            fields: { label: defineField.text() },
            admin: { layout: 'default' }
          })
        }
      })
    ]);
    const by = (name: string) => meta!.fieldDefinitions.find((f) => f.name === name)!;
    expect(by('compact').layout).toBe('compact');
    expect('layout' in by('plain')).toBe(false);
    expect('layout' in by('explicitDefault')).toBe(false);
  });
});
