import {
  Camera,
  Code2,
  Cpu,
  Film,
  Globe,
  LampFloor,
  Layers,
  Palette,
  Smartphone,
  Sparkles,
  Wrench,
  Zap,
} from "lucide-react";

const ICON_MAP = {
  Cpu,
  Globe,
  Film,
  LampFloor,
  Code2,
  Layers,
  Sparkles,
  Wrench,
  Smartphone,
  Zap,
  Camera,
  Palette,
};

export const AVAILABLE_SERVICE_ICONS = Object.keys(ICON_MAP);

export function ServiceIcon({
  name,
  className = "w-5 h-5",
}: {
  name: string;
  className?: string;
}) {
  const Icon = ICON_MAP[name as keyof typeof ICON_MAP] || Layers;
  return <Icon className={className} aria-hidden="true" />;
}
