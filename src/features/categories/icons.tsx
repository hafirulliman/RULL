import {
  ArrowDownLeft, ArrowLeftRight, ArrowUpRight, Baby, Banknote, BookOpen, Briefcase, Car, CircleDot, Clapperboard,
  Coffee, CreditCard, Dumbbell, Fuel, Gift, GraduationCap, HandHeart, HeartPulse, Home, Landmark, Laptop, Megaphone,
  Monitor, Package, Paperclip, PawPrint, PiggyBank, Plane, PlusCircle, Receipt, Scale, Shield, Shirt, ShoppingBag,
  ShoppingCart, Smartphone, Sparkles, TrendingUp, Users, Utensils, Wallet, Wifi, Wrench, Zap, type LucideIcon,
} from "lucide-react";
import { cn } from "@/lib/cn";

/** Icons a category can use. Stored in the database by these names. */
export const categoryIcons: Record<string, LucideIcon> = {
  utensils: Utensils, coffee: Coffee, "shopping-cart": ShoppingCart, "shopping-bag": ShoppingBag, car: Car, fuel: Fuel,
  plane: Plane, home: Home, zap: Zap, wifi: Wifi, smartphone: Smartphone, "heart-pulse": HeartPulse, dumbbell: Dumbbell,
  "graduation-cap": GraduationCap, "book-open": BookOpen, shield: Shield, clapperboard: Clapperboard, gift: Gift,
  "hand-heart": HandHeart, shirt: Shirt, baby: Baby, "paw-print": PawPrint, sparkles: Sparkles, receipt: Receipt,
  briefcase: Briefcase, wallet: Wallet, banknote: Banknote, "trending-up": TrendingUp, "piggy-bank": PiggyBank,
  "plus-circle": PlusCircle, package: Package, users: Users, megaphone: Megaphone, monitor: Monitor, laptop: Laptop,
  wrench: Wrench, scale: Scale, landmark: Landmark, paperclip: Paperclip, "credit-card": CreditCard,
  "arrow-down-left": ArrowDownLeft, "arrow-up-right": ArrowUpRight, "circle-dot": CircleDot,
};

export const categoryColors = [
  "#E45D29", "#D97706", "#A16207", "#17924F", "#0D9488", "#0891B2", "#2563EB",
  "#4F46E5", "#7C3AED", "#A21CAF", "#DB2777", "#DC2626", "#64748B", "#9A9AA3",
];

export function CategoryIcon({
  icon,
  color,
  className,
  transfer,
}: {
  icon?: string | null;
  color?: string | null;
  className?: string;
  transfer?: boolean;
}) {
  const Icon = transfer ? ArrowLeftRight : (icon && categoryIcons[icon]) || CircleDot;
  const c = transfer ? "#64748B" : color ?? "#9A9AA3";
  return (
    <span
      className={cn("grid shrink-0 place-items-center rounded-xl", className ?? "size-10")}
      style={{ backgroundColor: `${c}1F`, color: c }}
      aria-hidden
    >
      <Icon className="size-[18px]" strokeWidth={2} />
    </span>
  );
}
