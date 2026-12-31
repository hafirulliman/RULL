import {
  Activity,
  Apple,
  ArrowDownLeft,
  ArrowLeftRight,
  ArrowUpRight,
  Award,
  Baby,
  BadgePercent,
  Banknote,
  Bath,
  Beef,
  Bike,
  Bitcoin,
  BookOpen,
  Briefcase,
  BriefcaseBusiness,
  Building2,
  Bus,
  Camera,
  Candy,
  Car,
  CarFront,
  CarTaxiFront,
  Cat,
  ChartLine,
  Cigarette,
  CircleDot,
  CircleParking,
  Clapperboard,
  Clock,
  Coffee,
  Coins,
  Cookie,
  CreditCard,
  Croissant,
  CupSoda,
  Dices,
  Dog,
  Droplets,
  Drumstick,
  Dumbbell,
  EggFried,
  FileText,
  Film,
  Fish,
  Flame,
  Flower2,
  Footprints,
  Fuel,
  Gamepad2,
  Gem,
  Gift,
  Glasses,
  Goal,
  GraduationCap,
  Hammer,
  HandCoins,
  HandHeart,
  Handshake,
  Headphones,
  Heart,
  HeartPulse,
  Home,
  Hospital,
  Hotel,
  IceCreamCone,
  Joystick,
  KeyRound,
  Landmark,
  Laptop,
  Lightbulb,
  Luggage,
  MapPin,
  Medal,
  Megaphone,
  Milk,
  Monitor,
  Moon,
  Motorbike,
  Mountain,
  Music,
  Package,
  Palette,
  Paperclip,
  PawPrint,
  Percent,
  Phone,
  PiggyBank,
  Pill,
  Pizza,
  Plane,
  Plug,
  PlusCircle,
  Popcorn,
  Printer,
  Receipt,
  Refrigerator,
  Repeat,
  Salad,
  Sandwich,
  Scale,
  Scissors,
  Shield,
  ShieldCheck,
  Ship,
  Shirt,
  ShoppingBag,
  ShoppingBasket,
  ShoppingCart,
  Smartphone,
  Smile,
  Sofa,
  Soup,
  Sparkles,
  SprayCan,
  Star,
  Stethoscope,
  Store,
  Syringe,
  Tag,
  Target,
  Tent,
  Ticket,
  TrainFront,
  TrendingUp,
  Trophy,
  Truck,
  Tv,
  Undo2,
  Users,
  Utensils,
  Volleyball,
  Wallet,
  Watch,
  Wifi,
  Wrench,
  Zap,
  BanknoteArrowDown,
  BanknoteX,
  CircleMinus,
  TrendingDown,
  ReceiptText,
  CigaretteOff,
  Wind,
  Cloud,
  type LucideIcon,
} from "lucide-react";
import type { Enums } from "@/lib/database.types";
import { cn } from "@/lib/cn";

/**
 * Icons a category can use. Stored in the database by these names, so a name
 * must never be removed or renamed (old categories would lose their icon).
 */
export const categoryIcons: Record<string, LucideIcon> = {
  "cloud": Cloud,
  "wind": Wind,
  "cigarette-off": CigaretteOff,
  "receipt-text": ReceiptText,
  "trending-down": TrendingDown,
  "circle-minus": CircleMinus,
  "banknote-x": BanknoteX,
  "banknote-arrow-down": BanknoteArrowDown,
  "utensils": Utensils,
  "coffee": Coffee,
  "cup-soda": CupSoda,
  "pizza": Pizza,
  "sandwich": Sandwich,
  "soup": Soup,
  "salad": Salad,
  "drumstick": Drumstick,
  "beef": Beef,
  "fish": Fish,
  "egg-fried": EggFried,
  "cookie": Cookie,
  "croissant": Croissant,
  "ice-cream-cone": IceCreamCone,
  "candy": Candy,
  "apple": Apple,
  "milk": Milk,
  "shopping-basket": ShoppingBasket,
  "home": Home,
  "sofa": Sofa,
  "zap": Zap,
  "plug": Plug,
  "lightbulb": Lightbulb,
  "droplets": Droplets,
  "flame": Flame,
  "wifi": Wifi,
  "phone": Phone,
  "smartphone": Smartphone,
  "tv": Tv,
  "refrigerator": Refrigerator,
  "hammer": Hammer,
  "receipt": Receipt,
  "file-text": FileText,
  "car": Car,
  "car-front": CarFront,
  "car-taxi-front": CarTaxiFront,
  "motorbike": Motorbike,
  "bike": Bike,
  "bus": Bus,
  "train-front": TrainFront,
  "truck": Truck,
  "fuel": Fuel,
  "circle-parking": CircleParking,
  "wrench": Wrench,
  "shopping-cart": ShoppingCart,
  "shopping-bag": ShoppingBag,
  "shirt": Shirt,
  "footprints": Footprints,
  "watch": Watch,
  "glasses": Glasses,
  "gem": Gem,
  "spray-can": SprayCan,
  "scissors": Scissors,
  "sparkles": Sparkles,
  "tag": Tag,
  "package": Package,
  "credit-card": CreditCard,
  "heart-pulse": HeartPulse,
  "pill": Pill,
  "stethoscope": Stethoscope,
  "syringe": Syringe,
  "hospital": Hospital,
  "shield-check": ShieldCheck,
  "shield": Shield,
  "bath": Bath,
  "dumbbell": Dumbbell,
  "trophy": Trophy,
  "medal": Medal,
  "volleyball": Volleyball,
  "goal": Goal,
  "activity": Activity,
  "target": Target,
  "gamepad-2": Gamepad2,
  "joystick": Joystick,
  "dices": Dices,
  "music": Music,
  "headphones": Headphones,
  "palette": Palette,
  "camera": Camera,
  "clapperboard": Clapperboard,
  "popcorn": Popcorn,
  "film": Film,
  "plane": Plane,
  "luggage": Luggage,
  "hotel": Hotel,
  "map-pin": MapPin,
  "tent": Tent,
  "mountain": Mountain,
  "ship": Ship,
  "users": Users,
  "baby": Baby,
  "graduation-cap": GraduationCap,
  "book-open": BookOpen,
  "paw-print": PawPrint,
  "dog": Dog,
  "cat": Cat,
  "gift": Gift,
  "hand-heart": HandHeart,
  "heart": Heart,
  "flower-2": Flower2,
  "briefcase": Briefcase,
  "laptop": Laptop,
  "monitor": Monitor,
  "printer": Printer,
  "megaphone": Megaphone,
  "landmark": Landmark,
  "wallet": Wallet,
  "piggy-bank": PiggyBank,
  "trending-up": TrendingUp,
  "scale": Scale,
  "paperclip": Paperclip,
  "cigarette": Cigarette,
  "repeat": Repeat,
  "smile": Smile,
  "star": Star,
  "moon": Moon,
  "arrow-up-right": ArrowUpRight,
  "circle-dot": CircleDot,
  "banknote": Banknote,
  "briefcase-business": BriefcaseBusiness,
  "clock": Clock,
  "award": Award,
  "building-2": Building2,
  "handshake": Handshake,
  "store": Store,
  "hand-coins": HandCoins,
  "badge-percent": BadgePercent,
  "chart-line": ChartLine,
  "coins": Coins,
  "bitcoin": Bitcoin,
  "percent": Percent,
  "ticket": Ticket,
  "undo-2": Undo2,
  "key-round": KeyRound,
  "plus-circle": PlusCircle,
  "arrow-down-left": ArrowDownLeft,
};

export interface IconGroup { label: string; icons: string[] }

/** The icon picker, grouped, with a separate set for income and for expense categories. */
export const iconGroups: Record<Enums<"category_kind">, IconGroup[]> = {
  expense: [
    { label: "Food & drinks", icons: ["utensils", "coffee", "cup-soda", "pizza", "sandwich", "soup", "salad", "drumstick", "beef", "fish", "egg-fried", "cookie", "croissant", "ice-cream-cone", "candy", "apple", "milk", "shopping-basket"] },
    { label: "Home & bills", icons: ["home", "sofa", "zap", "plug", "lightbulb", "droplets", "flame", "wifi", "phone", "smartphone", "tv", "refrigerator", "hammer", "receipt", "file-text"] },
    { label: "Transport", icons: ["car", "car-front", "car-taxi-front", "motorbike", "bike", "bus", "train-front", "truck", "fuel", "circle-parking", "wrench"] },
    { label: "Shopping & personal", icons: ["shopping-cart", "shopping-bag", "shirt", "footprints", "watch", "glasses", "gem", "spray-can", "scissors", "sparkles", "tag", "package", "credit-card"] },
    { label: "Health", icons: ["heart-pulse", "pill", "stethoscope", "syringe", "hospital", "shield-check", "shield", "bath"] },
    { label: "Sports & hobbies", icons: ["dumbbell", "trophy", "medal", "volleyball", "goal", "activity", "target", "gamepad-2", "joystick", "dices", "music", "headphones", "palette", "camera"] },
    { label: "Entertainment & travel", icons: ["clapperboard", "popcorn", "film", "plane", "luggage", "hotel", "map-pin", "tent", "mountain", "ship"] },
    { label: "Family & giving", icons: ["users", "baby", "graduation-cap", "book-open", "paw-print", "dog", "cat", "gift", "hand-heart", "heart", "flower-2"] },
    { label: "Work & money", icons: ["briefcase", "laptop", "monitor", "printer", "megaphone", "landmark", "wallet", "piggy-bank", "trending-up", "scale", "paperclip"] },
    { label: "Deductions & fees", icons: ["banknote-arrow-down", "banknote-x", "circle-minus", "trending-down", "receipt-text", "percent"] },
    { label: "Vape & smoking", icons: ["cigarette", "wind", "cloud", "cigarette-off"] },
    { label: "Other", icons: ["repeat", "smile", "star", "moon", "arrow-up-right", "circle-dot"] },
  ],
  income: [
    { label: "Salary & work", icons: ["wallet", "banknote", "briefcase", "briefcase-business", "laptop", "clock", "award", "building-2", "handshake"] },
    { label: "Business & sales", icons: ["store", "hand-coins", "shopping-bag", "package", "truck", "megaphone", "badge-percent", "receipt"] },
    { label: "Investments & savings", icons: ["trending-up", "chart-line", "piggy-bank", "coins", "landmark", "bitcoin", "percent"] },
    { label: "Other income", icons: ["gift", "ticket", "undo-2", "key-round", "home", "hand-heart", "repeat", "sparkles", "plus-circle", "arrow-down-left", "circle-dot"] },
  ],
};

/**
 * The 15 colours offered for a category: pure colours. Categories saved with an
 * older colour keep it (the form still offers it). The icon fills its tile with
 * the colour and draws the symbol in white or black, whichever reads better.
 */
export const categoryColors = [
  "#E53935", // red
  "#FB8C00", // orange
  "#FFB300", // amber
  "#FDD835", // yellow
  "#7CB342", // lime
  "#43A047", // green
  "#00897B", // teal
  "#00ACC1", // cyan
  "#039BE5", // sky blue
  "#1E66F5", // blue
  "#3949AB", // indigo
  "#8E24AA", // purple
  "#E91E63", // pink
  "#795548", // brown
  "#757575", // grey
];

/** Relative luminance (WCAG) of a #RRGGBB colour. */
function luminance(hex: string): number {
  const ch = [1, 3, 5].map((i) => {
    const v = parseInt(hex.slice(i, i + 2), 16) / 255;
    return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * ch[0]! + 0.7152 * ch[1]! + 0.0722 * ch[2]!;
}

/**
 * White or black for an icon on a solid category colour: white when it is
 * clearly readable (contrast 3:1 or more), otherwise near-black.
 */
export function iconInk(hex: string): string {
  if (!/^#[0-9a-f]{6}$/i.test(hex)) return "#FFFFFF";
  return 1.05 / (luminance(hex) + 0.05) >= 3 ? "#FFFFFF" : "#18181B";
}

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
      style={{ backgroundColor: c, color: iconInk(c) }}
      aria-hidden
    >
      <Icon className="size-[18px]" strokeWidth={2} />
    </span>
  );
}
