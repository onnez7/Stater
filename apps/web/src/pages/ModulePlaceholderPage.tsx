import { ArrowLeft, Layers } from 'lucide-react';
import { Link } from '@tanstack/react-router';
import { GlassButton, GlassCard, StatusPill } from '../components/ui/Glass';

export function ModulePlaceholderPage({
  title,
  phase,
  description,
  highlights,
}: {
  title: string;
  phase: string;
  description: string;
  highlights: string[];
}) {
  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="text-3xl font-semibold tracking-tight">{title}</h1>
            <StatusPill tone="accent">{phase}</StatusPill>
          </div>
          <p className="mt-1 text-sm text-[var(--Upside-text-secondary)]">{description}</p>
        </div>
        <Link to="/">
          <GlassButton>
            <ArrowLeft className="h-4 w-4" />
            Voltar ao Overview
          </GlassButton>
        </Link>
      </div>

      <GlassCard large className="space-y-4">
        <div className="flex items-center gap-2 text-sm font-semibold">
          <Layers className="h-4 w-4 text-[#FF6A1A]" />
          O que entra neste módulo
        </div>
        <ul className="grid gap-2 sm:grid-cols-2">
          {highlights.map((item) => (
            <li
              key={item}
              className="rounded-2xl border border-white/10 bg-white/[0.04] px-4 py-3 text-sm text-[var(--Upside-text-secondary)]"
            >
              {item}
            </li>
          ))}
        </ul>
      </GlassCard>
    </div>
  );
}
