import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { ManualArticle } from '@/components/guide/manual';
import { ARTICLES, articleFor } from '@/lib/guide/manual';
import { requireAdmin } from '@/server/auth/session';

export async function generateMetadata({ params }: PageProps<'/admin/guide/[slug]'>): Promise<Metadata> {
  const { slug } = await params;
  return { title: ARTICLES.find((a) => a.slug === slug)?.title ?? 'Guide' };
}

export default async function Page({ params }: PageProps<'/admin/guide/[slug]'>) {
  await requireAdmin();
  const a = articleFor('ADMIN', (await params).slug);
  if (!a) notFound();
  return <ManualArticle scope="ADMIN" base="/admin/guide" a={a} />;
}
