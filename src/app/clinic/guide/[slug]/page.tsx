import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { ManualArticle } from '@/components/guide/manual';
import { ARTICLES, articleFor } from '@/lib/guide/manual';
import { requireClinic } from '@/server/auth/session';

export async function generateMetadata({ params }: PageProps<'/clinic/guide/[slug]'>): Promise<Metadata> {
  const { slug } = await params;
  return { title: ARTICLES.find((a) => a.slug === slug)?.title ?? 'Guide' };
}

export default async function Page({ params }: PageProps<'/clinic/guide/[slug]'>) {
  const user = await requireClinic();
  const a = articleFor(user.role, (await params).slug);
  if (!a) notFound();
  return <ManualArticle scope={user.role} base="/clinic/guide" a={a} />;
}
