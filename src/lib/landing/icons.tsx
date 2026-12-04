import type { LucideIcon } from "lucide-react";
import {
  Award,
  BookOpen,
  Building2,
  Calendar,
  Car,
  CheckCircle2,
  Clock,
  Compass,
  CreditCard,
  Download,
  FileText,
  Globe,
  GraduationCap,
  HeartPulse,
  Hotel,
  Info,
  Mail,
  MapPin,
  Mic,
  Phone,
  QrCode,
  ShieldCheck,
  Sparkles,
  Star,
  Stethoscope,
  Ticket,
  Train,
  Trophy,
  Users,
  Utensils,
  Video,
  Zap,
} from "lucide-react";
import type { LandingIconName } from "./types";

const ICON_COMPONENTS: Record<LandingIconName, LucideIcon> = {
  award: Award,
  "book-open": BookOpen,
  "building-2": Building2,
  calendar: Calendar,
  car: Car,
  "check-circle": CheckCircle2,
  clock: Clock,
  compass: Compass,
  "credit-card": CreditCard,
  download: Download,
  "file-text": FileText,
  globe: Globe,
  "graduation-cap": GraduationCap,
  "heart-pulse": HeartPulse,
  hotel: Hotel,
  info: Info,
  mail: Mail,
  "map-pin": MapPin,
  mic: Mic,
  phone: Phone,
  "qr-code": QrCode,
  "shield-check": ShieldCheck,
  sparkles: Sparkles,
  star: Star,
  stethoscope: Stethoscope,
  ticket: Ticket,
  train: Train,
  trophy: Trophy,
  users: Users,
  utensils: Utensils,
  video: Video,
  zap: Zap,
};

export const LANDING_ICON_OPTIONS: { name: LandingIconName; label: string }[] = [
  { name: "stethoscope", label: "Y khoa" },
  { name: "heart-pulse", label: "Sức khỏe" },
  { name: "graduation-cap", label: "Chứng chỉ CME" },
  { name: "award", label: "Giải thưởng" },
  { name: "trophy", label: "Vinh danh" },
  { name: "users", label: "Đại biểu" },
  { name: "mic", label: "Diễn giả" },
  { name: "calendar", label: "Lịch trình" },
  { name: "clock", label: "Thời gian" },
  { name: "map-pin", label: "Địa điểm" },
  { name: "building-2", label: "Hội trường" },
  { name: "hotel", label: "Khách sạn" },
  { name: "car", label: "Bãi đỗ xe" },
  { name: "train", label: "Di chuyển" },
  { name: "compass", label: "Chỉ đường" },
  { name: "utensils", label: "Gala / Ẩm thực" },
  { name: "ticket", label: "Vé / Gói phí" },
  { name: "credit-card", label: "Thanh toán" },
  { name: "qr-code", label: "QR Check-in" },
  { name: "shield-check", label: "Bảo mật / Tin cậy" },
  { name: "check-circle", label: "Xác nhận" },
  { name: "book-open", label: "Tài liệu" },
  { name: "file-text", label: "Văn bản / PDF" },
  { name: "download", label: "Tải xuống" },
  { name: "video", label: "Video" },
  { name: "globe", label: "Trực tuyến" },
  { name: "mail", label: "Email" },
  { name: "phone", label: "Hotline" },
  { name: "info", label: "Thông tin" },
  { name: "sparkles", label: "Nổi bật" },
  { name: "star", label: "Ưu tiên" },
  { name: "zap", label: "Nhanh chóng" },
];

export function getLandingIconComponent(name: LandingIconName | string | undefined): LucideIcon {
  if (name && name in ICON_COMPONENTS) {
    return ICON_COMPONENTS[name as LandingIconName];
  }
  return Sparkles;
}

export function LandingIcon({
  name,
  size = 20,
  strokeWidth = 1.8,
  className,
  "aria-hidden": ariaHidden = true,
}: {
  name: LandingIconName | string | undefined;
  size?: number;
  strokeWidth?: number;
  className?: string;
  "aria-hidden"?: boolean;
}) {
  const props = { size, strokeWidth, className, "aria-hidden": ariaHidden };
  switch (name) {
    case "award": return <Award {...props} />;
    case "book-open": return <BookOpen {...props} />;
    case "building-2": return <Building2 {...props} />;
    case "calendar": return <Calendar {...props} />;
    case "car": return <Car {...props} />;
    case "check-circle": return <CheckCircle2 {...props} />;
    case "clock": return <Clock {...props} />;
    case "compass": return <Compass {...props} />;
    case "credit-card": return <CreditCard {...props} />;
    case "download": return <Download {...props} />;
    case "file-text": return <FileText {...props} />;
    case "globe": return <Globe {...props} />;
    case "graduation-cap": return <GraduationCap {...props} />;
    case "heart-pulse": return <HeartPulse {...props} />;
    case "hotel": return <Hotel {...props} />;
    case "info": return <Info {...props} />;
    case "mail": return <Mail {...props} />;
    case "map-pin": return <MapPin {...props} />;
    case "mic": return <Mic {...props} />;
    case "phone": return <Phone {...props} />;
    case "qr-code": return <QrCode {...props} />;
    case "shield-check": return <ShieldCheck {...props} />;
    case "star": return <Star {...props} />;
    case "stethoscope": return <Stethoscope {...props} />;
    case "ticket": return <Ticket {...props} />;
    case "train": return <Train {...props} />;
    case "trophy": return <Trophy {...props} />;
    case "users": return <Users {...props} />;
    case "utensils": return <Utensils {...props} />;
    case "video": return <Video {...props} />;
    case "zap": return <Zap {...props} />;
    case "sparkles":
    default:
      return <Sparkles {...props} />;
  }
}
