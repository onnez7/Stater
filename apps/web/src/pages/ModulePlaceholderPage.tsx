import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { ArrowLeft, Layers } from 'lucide-react';
import { Link } from '@tanstack/react-router';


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
            <Badge variant="accent">{phase}</Badge>
          </div>
          <p className="mt-1 text-sm text-[var(--Upside-text-secondary)]">{description}</p>
        </div>
        <Link to="/">
          <Button variant="secondary">
            <ArrowLeft className="h-4 w-4" />
            Voltar ao Overview
          </Button>
        </Link>
      </div>

      <Card className="p-5 sm:p-6 space-y-4">
        <div className="flex items-center gap-2 text-sm font-semibold">
          <Layers className="h-4 w-4 text-[var(--text-accent)]" />
          O que entra neste módulo
        </div>
        <ul className="grid gap-2 sm:grid-cols-2">
          {highlights.map((item) => (
            <li
              key={item}
              className="rounded-2xl border border-border bg-muted px-4 py-3 text-sm text-[var(--Upside-text-secondary)]"
            >
              {item}
            </li>
          ))}
        </ul>
      </Card>
    </div>
  );
}
