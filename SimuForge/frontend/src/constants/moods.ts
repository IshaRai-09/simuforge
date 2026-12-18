export interface MoodPreset {
  id: string
  name: string
  description: string
  colors: string[]
  roughness: number
  metalness: number
  emissive: string
  lightingHint: string
}

export const MOOD_PRESETS: MoodPreset[] = [
  {
    id: 'calm',
    name: 'Calm',
    description: 'Soft blues and muted surfaces with gentle visual intensity.',
    colors: ['#93c5fd', '#bfdbfe', '#64748b', '#cbd5e1'],
    roughness: 0.62,
    metalness: 0.12,
    emissive: '#0f172a',
    lightingHint: 'Soft ambient',
  },
  {
    id: 'focus',
    name: 'Focus',
    description: 'Neutral professional tones for engineering review.',
    colors: ['#94a3b8', '#cbd5e1', '#64748b', '#e2e8f0'],
    roughness: 0.42,
    metalness: 0.38,
    emissive: '#000000',
    lightingHint: 'Balanced studio',
  },
  {
    id: 'energetic',
    name: 'Energetic',
    description: 'Bright, high-contrast accents for presentation models.',
    colors: ['#f97316', '#22d3ee', '#facc15', '#ef4444'],
    roughness: 0.28,
    metalness: 0.22,
    emissive: '#1e293b',
    lightingHint: 'High contrast',
  },
  {
    id: 'creative',
    name: 'Creative',
    description: 'Expressive purple, pink, and teal combinations.',
    colors: ['#a78bfa', '#f472b6', '#2dd4bf', '#818cf8'],
    roughness: 0.35,
    metalness: 0.18,
    emissive: '#1e1b4b',
    lightingHint: 'Colorful accents',
  },
  {
    id: 'nature',
    name: 'Nature',
    description: 'Greens and earth tones for organic product studies.',
    colors: ['#4ade80', '#86efac', '#a3a36a', '#92400e'],
    roughness: 0.7,
    metalness: 0.08,
    emissive: '#052e16',
    lightingHint: 'Warm daylight',
  },
  {
    id: 'midnight',
    name: 'Midnight',
    description: 'Dark navy, indigo, and cyan for night-shift visualization.',
    colors: ['#1e3a8a', '#312e81', '#22d3ee', '#0f172a'],
    roughness: 0.32,
    metalness: 0.55,
    emissive: '#082f49',
    lightingHint: 'Cool rim light',
  },
  {
    id: 'sunset',
    name: 'Sunset',
    description: 'Warm orange, gold, and pink highlights.',
    colors: ['#fb923c', '#f43f5e', '#fbbf24', '#fb7185'],
    roughness: 0.4,
    metalness: 0.25,
    emissive: '#7c2d12',
    lightingHint: 'Warm key light',
  },
  {
    id: 'minimal',
    name: 'Minimal',
    description: 'White, gray, and black with subtle surface variation.',
    colors: ['#f8fafc', '#cbd5e1', '#475569', '#0f172a'],
    roughness: 0.5,
    metalness: 0.1,
    emissive: '#000000',
    lightingHint: 'Gallery lighting',
  },
]

export const FINISH_PRESETS = [
  { id: 'matte', name: 'Matte', roughness: 0.82, metalness: 0.05, opacity: 1 },
  { id: 'glossy', name: 'Glossy', roughness: 0.16, metalness: 0.18, opacity: 1 },
  { id: 'metallic', name: 'Metallic', roughness: 0.22, metalness: 0.86, opacity: 1 },
  { id: 'plastic', name: 'Plastic', roughness: 0.48, metalness: 0.08, opacity: 1 },
  { id: 'glass', name: 'Glass-like', roughness: 0.08, metalness: 0.04, opacity: 0.38 },
  { id: 'rubber', name: 'Rubber', roughness: 0.9, metalness: 0.02, opacity: 1 },
  { id: 'ceramic', name: 'Ceramic', roughness: 0.34, metalness: 0.06, opacity: 1 },
] as const
