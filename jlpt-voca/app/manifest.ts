import type { MetadataRoute } from 'next';

export default function manifest(): MetadataRoute.Manifest {
  return {
    id: '/',
    name: '하루 단어 · JLPT',
    short_name: '하루 단어',
    description: '날마다 새 단어를 익히고 일본어 타이핑으로 외워요.',
    lang: 'ko',
    start_url: '/',
    scope: '/',
    display: 'standalone',
    background_color: '#f8f7fb',
    theme_color: '#5140a7',
    icons: [
      { src: '/icons/haru-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
      { src: '/icons/haru-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
      { src: '/icons/haru-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
    ],
    categories: ['education'],
  };
}
