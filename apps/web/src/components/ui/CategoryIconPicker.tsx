import {
  IconArrowsLeftRight,
  IconBabyCarriage,
  IconBarbell,
  IconBook,
  IconBriefcase,
  IconBuilding,
  IconBuildingBank,
  IconBus,
  IconCar,
  IconCash,
  IconChartLine,
  IconCoffee,
  IconCoinBitcoin,
  IconCoins,
  IconCreditCard,
  IconDeviceGamepad2,
  IconDeviceLaptop,
  IconDeviceTv,
  IconDots,
  IconDroplet,
  IconFirstAidKit,
  IconFlame,
  IconGasStation,
  IconGift,
  IconHeart,
  IconHeartbeat,
  IconHome,
  IconMusic,
  IconPaw,
  IconPhone,
  IconPigMoney,
  IconPill,
  IconPizza,
  IconPlane,
  IconPlug,
  IconReceipt,
  IconRepeat,
  IconSchool,
  IconSearch,
  IconShirt,
  IconShoppingBag,
  IconShoppingCart,
  IconSparkles,
  IconTag,
  IconToolsKitchen2,
  IconTrendingUp,
  IconWallet,
  IconWifi,
} from '@tabler/icons-react';
import { useMemo, useState, type ComponentType } from 'react';
import { cn } from '../../lib/utils';

type TablerIconComponent = ComponentType<{ size?: number; stroke?: number; className?: string; color?: string }>;

export interface CategoryIconEntry {
  name: string;
  label: string;
  keywords: string;
  component: TablerIconComponent;
}

export const CATEGORY_ICON_OPTIONS: CategoryIconEntry[] = [
  { name: 'IconTag', label: 'Geral', keywords: 'tag etiqueta geral categoria', component: IconTag },
  { name: 'IconToolsKitchen2', label: 'Alimentação', keywords: 'comida restaurante almoco jantar', component: IconToolsKitchen2 },
  { name: 'IconShoppingCart', label: 'Mercado', keywords: 'supermercado compras feira', component: IconShoppingCart },
  { name: 'IconCoffee', label: 'Café', keywords: 'cafe padaria lanche', component: IconCoffee },
  { name: 'IconPizza', label: 'Delivery', keywords: 'pizza ifood delivery fastfood', component: IconPizza },
  { name: 'IconHome', label: 'Moradia', keywords: 'casa aluguel condominio moradia', component: IconHome },
  { name: 'IconPlug', label: 'Energia', keywords: 'luz energia eletrica conta', component: IconPlug },
  { name: 'IconDroplet', label: 'Água', keywords: 'agua saneamento conta', component: IconDroplet },
  { name: 'IconWifi', label: 'Internet', keywords: 'wifi internet fibra', component: IconWifi },
  { name: 'IconPhone', label: 'Celular', keywords: 'telefone celular plano', component: IconPhone },
  { name: 'IconCar', label: 'Transporte', keywords: 'carro uber 99 transporte', component: IconCar },
  { name: 'IconGasStation', label: 'Combustível', keywords: 'gasolina etanol posto', component: IconGasStation },
  { name: 'IconBus', label: 'Ônibus / Metrô', keywords: 'onibus metro passagem', component: IconBus },
  { name: 'IconPlane', label: 'Viagem', keywords: 'viagem aviao hotel turismo', component: IconPlane },
  { name: 'IconHeartbeat', label: 'Saúde', keywords: 'saude medico plano consulta', component: IconHeartbeat },
  { name: 'IconPill', label: 'Farmácia', keywords: 'farmacia remedio medicamento', component: IconPill },
  { name: 'IconFirstAidKit', label: 'Emergência', keywords: 'hospital emergencia saude', component: IconFirstAidKit },
  { name: 'IconBarbell', label: 'Academia', keywords: 'academia treino esporte fitness', component: IconBarbell },
  { name: 'IconShoppingBag', label: 'Compras', keywords: 'compras shopping loja', component: IconShoppingBag },
  { name: 'IconShirt', label: 'Roupas', keywords: 'roupa vestuario moda calcado', component: IconShirt },
  { name: 'IconDeviceTv', label: 'Streaming', keywords: 'netflix streaming tv cinema', component: IconDeviceTv },
  { name: 'IconMusic', label: 'Música', keywords: 'spotify musica show', component: IconMusic },
  { name: 'IconDeviceGamepad2', label: 'Games', keywords: 'jogos games lazer psn steam', component: IconDeviceGamepad2 },
  { name: 'IconRepeat', label: 'Assinaturas', keywords: 'assinatura recorrente mensal', component: IconRepeat },
  { name: 'IconSchool', label: 'Educação', keywords: 'escola faculdade curso estudo', component: IconSchool },
  { name: 'IconBook', label: 'Livros', keywords: 'livro leitura kindle', component: IconBook },
  { name: 'IconDeviceLaptop', label: 'Tecnologia', keywords: 'computador notebook software ti', component: IconDeviceLaptop },
  { name: 'IconBriefcase', label: 'Trabalho', keywords: 'trabalho salario escritorio pj', component: IconBriefcase },
  { name: 'IconBuilding', label: 'Empresa', keywords: 'empresa cnpj escritorio negocio', component: IconBuilding },
  { name: 'IconBuildingBank', label: 'Banco / Taxas', keywords: 'banco tarifa imposto iof', component: IconBuildingBank },
  { name: 'IconCreditCard', label: 'Cartão', keywords: 'cartao fatura credito', component: IconCreditCard },
  { name: 'IconWallet', label: 'Carteira', keywords: 'carteira dinheiro caixa', component: IconWallet },
  { name: 'IconCash', label: 'Salário / Renda', keywords: 'salario receita pagamento renda', component: IconCash },
  { name: 'IconCoins', label: 'Dividendos', keywords: 'dividendos proventos juros', component: IconCoins },
  { name: 'IconPigMoney', label: 'Reserva', keywords: 'poupanca reserva economia meta', component: IconPigMoney },
  { name: 'IconTrendingUp', label: 'Investimentos', keywords: 'investimento acoes fii bolsa', component: IconTrendingUp },
  { name: 'IconChartLine', label: 'Corretora', keywords: 'corretora grafico rendimento', component: IconChartLine },
  { name: 'IconCoinBitcoin', label: 'Cripto', keywords: 'bitcoin cripto binance eth', component: IconCoinBitcoin },
  { name: 'IconArrowsLeftRight', label: 'Transferência', keywords: 'pix transferencia ted doc', component: IconArrowsLeftRight },
  { name: 'IconReceipt', label: 'Impostos / Notas', keywords: 'imposto das boleto nota fiscal', component: IconReceipt },
  { name: 'IconPaw', label: 'Pets', keywords: 'pet cachorro gato veterinario', component: IconPaw },
  { name: 'IconGift', label: 'Presentes', keywords: 'presente aniversario doacao', component: IconGift },
  { name: 'IconHeart', label: 'Família / Doação', keywords: 'familia casal amor doacao', component: IconHeart },
  { name: 'IconBabyCarriage', label: 'Filhos', keywords: 'filho bebe crianca', component: IconBabyCarriage },
  { name: 'IconSparkles', label: 'Beleza / Cuidados', keywords: 'beleza salao estetica cuidado', component: IconSparkles },
  { name: 'IconFlame', label: 'Gás / Utilidades', keywords: 'gas aquecimento utilidade', component: IconFlame },
  { name: 'IconDots', label: 'Outros', keywords: 'outros diversos', component: IconDots },
];

const ICON_MAP = new Map<string, TablerIconComponent>(
  CATEGORY_ICON_OPTIONS.map((i) => [i.name, i.component]),
);

// Legacy aliases (from lucide / old default strings)
const LEGACY_ICON_ALIASES: Record<string, string> = {
  utensils: 'IconToolsKitchen2',
  'shopping-cart': 'IconShoppingCart',
  home: 'IconHome',
  car: 'IconCar',
  heart: 'IconHeartbeat',
  'gamepad-2': 'IconDeviceGamepad2',
  repeat: 'IconRepeat',
  'graduation-cap': 'IconSchool',
  briefcase: 'IconBriefcase',
  'trending-up': 'IconTrendingUp',
  'arrow-left-right': 'IconArrowsLeftRight',
  tag: 'IconTag',
  wallet: 'IconWallet',
  sparkles: 'IconSparkles',
};

export const CATEGORY_COLOR_PRESETS = [
  '#F26B21',
  '#2F7BE0',
  '#2BD97C',
  '#C6F31B',
  '#F0334D',
  '#B8B1F6',
  '#F5B841',
  '#EC4899',
  '#06B6D4',
  '#8B5CF6',
  '#14B8A6',
  '#A6A6A6',
];

export function CategoryIcon({
  name,
  color,
  size = 16,
  className,
}: {
  name?: string | null;
  color?: string | null;
  size?: number;
  className?: string;
}) {
  const key = name ? (LEGACY_ICON_ALIASES[name] ?? name) : 'IconTag';
  const Icon = ICON_MAP.get(key) ?? IconTag;
  return <Icon size={size} stroke={1.85} color={color ?? 'currentColor'} className={className} />;
}

export function CategoryIconPicker({
  icon,
  iconColor,
  onChangeIcon,
  onChangeColor,
}: {
  icon: string;
  iconColor: string;
  onChangeIcon: (next: string) => void;
  onChangeColor: (next: string) => void;
}) {
  const [search, setSearch] = useState('');

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return CATEGORY_ICON_OPTIONS;
    return CATEGORY_ICON_OPTIONS.filter(
      (opt) => opt.label.toLowerCase().includes(q) || opt.keywords.includes(q) || opt.name.toLowerCase().includes(q),
    );
  }, [search]);

  return (
    <div className="space-y-3 rounded-[16px] border border-[var(--border-default)] bg-[var(--surface-elevated)] p-3">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2.5">
          <div
            className="flex h-10 w-10 items-center justify-center rounded-[12px] border border-[var(--border-default)]"
            style={{ backgroundColor: `${iconColor}20` }}
          >
            <CategoryIcon name={icon} color={iconColor} size={20} />
          </div>
          <div>
            <div className="text-xs font-medium text-[var(--text-primary)]">Ícone e cor</div>
            <div className="text-[11px] text-[var(--text-muted)]">Tabler Icons</div>
          </div>
        </div>
        <label className="flex cursor-pointer items-center gap-1.5 rounded-full border border-[var(--border-default)] bg-[var(--surface-card)] px-2.5 py-1 text-[11px] text-[var(--text-secondary)]">
          <span>Cor</span>
          <input
            type="color"
            value={iconColor}
            onChange={(e) => onChangeColor(e.target.value)}
            className="h-4 w-4 cursor-pointer rounded-full border-0 bg-transparent p-0"
          />
        </label>
      </div>

      <div className="flex flex-wrap gap-1.5">
        {CATEGORY_COLOR_PRESETS.map((hex) => (
          <button
            key={hex}
            type="button"
            onClick={() => onChangeColor(hex)}
            aria-label={`Cor ${hex}`}
            className={cn(
              'h-6 w-6 cursor-pointer rounded-full border-2 transition',
              iconColor.toLowerCase() === hex.toLowerCase()
                ? 'scale-110 border-[var(--text-primary)]'
                : 'border-transparent',
            )}
            style={{ backgroundColor: hex }}
          />
        ))}
      </div>

      <div className="relative">
        <IconSearch
          size={14}
          className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[var(--text-muted)]"
        />
        <input
          type="text"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Buscar ícone (ex: mercado, casa, viagem)..."
          className="w-full rounded-[12px] border border-[var(--border-default)] bg-[var(--surface-card)] py-1.5 pl-8 pr-3 text-xs text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--action-primary)] focus:outline-none"
        />
      </div>

      <div className="grid max-h-40 grid-cols-7 gap-1.5 overflow-y-auto pr-1 sm:grid-cols-9">
        {filtered.map((opt) => {
          const Comp = opt.component;
          const active = icon === opt.name;
          return (
            <button
              key={opt.name}
              type="button"
              onClick={() => onChangeIcon(opt.name)}
              title={opt.label}
              className={cn(
                'flex h-9 w-9 cursor-pointer items-center justify-center rounded-[10px] border transition',
                active
                  ? 'border-[var(--action-primary)] bg-[var(--accent-soft)]'
                  : 'border-transparent bg-[var(--surface-card)] hover:border-[var(--border-default)]',
              )}
            >
              <Comp size={18} stroke={1.8} color={active ? iconColor : undefined} />
            </button>
          );
        })}
      </div>
    </div>
  );
}
