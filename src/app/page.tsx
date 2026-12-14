import type { Metadata } from "next";
import dynamic from "next/dynamic";
import Image from "next/image";
import Link from "next/link";
import {
  ArrowDownLeft,
  ArrowRight,
  ArrowUpRight,
  BarChart3,
  Check,
  CreditCard,
  Gamepad2,
  Globe,
  Heart,
  LayoutTemplate,
  Mail,
  QrCode,
  ScanFace,
  ScanLine,
} from "lucide-react";
import { GAME_MODULES } from "@/lib/game/catalog";
import {
  AuthStartButton,
  HeaderAuthCta,
  ScrollCraftEffects,
} from "@/components/home/HeaderAuthCta";
import { DemoVideoPlayer } from "@/components/home/DemoVideoPlayer";
import { GameRailControls } from "@/components/home/GameRailControls";
import {
  formatBusinessRegLine,
  formatHotlineHref,
  getLegalConfig,
  LEGAL_POLICY_LINKS,
} from "@/lib/legal-config";
import { MoitComplianceBadge } from "@/components/legal/SiteLegalFooter";
import styles from "./home.module.css";

const GuestJourney = dynamic(
  () => import("@/components/landing/GuestJourney").then((m) => m.GuestJourney),
  {
    loading: () => (
      <section
        id="how"
        aria-label="Quy trình khách tham dự"
        style={{ minHeight: 520, background: "#f4f8fa" }}
      />
    ),
  },
);

export const metadata: Metadata = {
  title: "I-solution Manager — Landing Page sự kiện, Đăng ký & Check-in CME",
  description:
    "Tự động tạo Landing Page sự kiện kéo thả với tên miền phụ riêng, tích hợp biểu mẫu đăng ký & thanh toán PayOS, gửi thiệp mời QR cá nhân hóa và check-in chuyên nghiệp.",
  openGraph: {
    title: "I-solution Manager — Nền tảng tổ chức hội thảo & sự kiện trọn gói",
    description:
      "Landing Page kéo thả + tên miền riêng, đăng ký & thanh toán PayOS, thiệp mời QR và điểm danh đa buổi theo thời gian thực.",
    type: "website",
    locale: "vi_VN",
  },
};

const CAPABILITIES = [
  {
    icon: LayoutTemplate,
    title: "Landing Page kéo thả tự động",
    text: "Khởi tạo trang sự kiện chuyên nghiệp ngay khi tạo sự kiện — chỉnh sửa trực quan 15 khối nội dung mà không cần lập trình.",
    href: "/admin/events",
  },
  {
    icon: Globe,
    title: "Tên miền phụ riêng (Subdomain)",
    text: "Xuất bản dưới thương hiệu riêng như hoithao.donvicuaban.vn với SSL tự động, tối ưu chia sẻ Zalo & Facebook.",
    href: "/admin/events",
  },
  {
    icon: CreditCard,
    title: "Đăng ký đa hạng vé & PayOS",
    text: "Nhúng form đăng ký ngay trên Landing Page, hỗ trợ giá theo hạng vé, đối soát PayOS tự động và cấp QR sau thanh toán.",
    href: "/admin/forms",
  },
  {
    icon: ScanFace,
    title: "QR & Face check-in VIP",
    text: "Đón khách nhanh theo từng buổi (Hội thảo, Gala) và hội trường được phân bằng quét QR hoặc nhận diện khuôn mặt.",
    href: "/admin/forms",
  },
  {
    icon: Mail,
    title: "Email & thiệp mời PDF đa trang",
    text: "Gửi thư cá nhân hóa kèm thiệp PDF vector sắc nét từ danh sách Excel qua hộp thư SMTP riêng hoặc Resend.",
    href: "/admin/tools/mail-merge",
  },
  {
    icon: BarChart3,
    title: "Báo cáo tham dự tức thì",
    text: "Theo dõi đăng ký, doanh thu PayOS, tỉ lệ điểm danh từng buổi theo thời gian thực và xuất báo cáo Excel chuẩn in.",
    href: "/admin/forms",
  },
];

const FEATURED = ["quiz", "wheel", "trucxanh", "handslice"]
  .map((id) => GAME_MODULES.find((game) => game.id === id))
  .filter((game) => game !== undefined);

const GAME_DESCRIPTIONS: Record<string, string> = {
  quiz: "Cùng thử tài kiến thức",
  wheel: "Một vòng quay, nhiều bất ngờ",
  trucxanh: "Lật ô, tìm cặp, kết nối",
  handslice: "Chuyển động để nhập cuộc",
};

export default function HomePage() {
  const legalConfig = getLegalConfig();
  const hotlineHref = formatHotlineHref(legalConfig.hotline);
  return (
    <main id="home-root" className={styles.home}>
      <ScrollCraftEffects rootId="home-root" />
      <a className={styles.skipLink} href="#main-content">
        Đến nội dung chính
      </a>
      <HeaderAuthCta>
        <Link
          href="/"
          className={styles.brand}
          aria-label="I-solution Manager, trang chủ"
        >
          <span className={styles.brandMark}>
            <QrCode size={22} strokeWidth={1.7} />
          </span>
          <span>
            I-solution <span className={styles.brandSuffix}>Manager</span>
          </span>
        </Link>
        <nav className={styles.desktopNav} aria-label="Điều hướng chính">
          <a href="#how">Quy trình</a>
          <a href="#features">Giải pháp</a>
          <a href="#games">Game tương tác</a>
        </nav>
      </HeaderAuthCta>

      <section
        id="main-content"
        className={styles.hero}
        data-sc-act="flow"
        aria-labelledby="hero-heading"
      >
        <div className={`${styles.container} ${styles.heroInner}`}>
          <div className={styles.heroCopy}>
            <p className={styles.eyebrow}>
              <span /> Từ Landing Page đến lời chào tại quầy
            </p>
            <h1 id="hero-heading">
              Sự kiện chỉn chu.
              <br />
              <span>Từ lần chạm đầu.</span>
            </h1>
            <p className={styles.heroDescription}>
              Tự động tạo Landing Page tên miền riêng, nhúng form đăng ký &amp;
              thanh toán PayOS, gửi thư mời QR và check-in trọn gói trong một
              nền tảng.
            </p>
            <div className={styles.heroActions}>
              <AuthStartButton className={styles.button} iconSize={18} />
              <a href="#how" className={styles.textLink}>
                Khám phá quy trình <ArrowRight size={17} />
              </a>
            </div>
          </div>
          <div
            className={styles.heroScene}
            role="img"
            aria-label="Minh họa thư mời, thẻ khách QR và xác nhận check-in kết nối trong một hành trình"
          >
            <div
              className={styles.sceneOrbit}
              data-sc-parallax="0.5"
              aria-hidden="true"
            >
              <span />
              <span />
              <span />
            </div>
            <div
              className={styles.invitePlane}
              data-sc-parallax="-0.45"
              aria-hidden="true"
            >
              <div className={styles.invitePaper}>
                <Image
                  src="/landing/conference-invitation.webp"
                  alt=""
                  width={1054}
                  height={1493}
                  sizes="234px"
                  priority
                />
              </div>
            </div>
            <div
              className={styles.passPlane}
              data-sc-parallax="-1.15"
              aria-hidden="true"
            >
              <div className={styles.passTilt} data-sc-tilt="3">
                <div className={styles.guestPass}>
                  <div className={styles.passTop}>
                    <QrCode size={20} />
                    <span>I-solution Manager</span>
                    <ArrowUpRight size={17} />
                  </div>
                  <div className={styles.passBody}>
                    <span className={styles.passTag}>GUEST PASS</span>
                    <h2>
                      Chào mừng
                      <br />
                      bạn đến!
                    </h2>
                    <p>Một mã QR. Trọn hành trình.</p>
                    <Image
                      src="/landing/guest-pass.svg"
                      alt=""
                      width={146}
                      height={146}
                      priority
                    />
                    <span className={styles.passCaption}>QR MINH HỌA</span>
                  </div>
                  <div className={styles.passTear}>
                    <span />
                    <i />
                    <span />
                  </div>
                  <div className={styles.passBottom}>
                    <span>HỘI THẢO &amp; SỰ KIỆN</span>
                    <span>Landing · Đăng ký · PayOS</span>
                  </div>
                </div>
              </div>
            </div>
            <div
              className={styles.receiptPlane}
              data-sc-parallax="-1.85"
              aria-hidden="true"
            >
              <div className={styles.checkinReceipt}>
                <span className={styles.receiptIcon}>
                  <Check size={20} />
                </span>
                <div>
                  <strong>Sẵn sàng đón khách</strong>
                  <span>QR check-in &amp; nhận diện VIP</span>
                </div>
                <ScanLine size={21} />
              </div>
            </div>
            <div className={styles.sceneCaption} aria-hidden="true">
              <span /> Một trải nghiệm liền mạch, từ trước giờ khai mạc.
            </div>
          </div>
        </div>
      </section>

      <section className={styles.intro} aria-label="Tổng quan giải pháp">
        <div className={`${styles.container} ${styles.introInner}`} data-sc-in>
          <p>
            Bạn chăm chút nội dung.
            <br />
            <strong>Phần vận hành, đã có công cụ.</strong>
          </p>
          <div>
            <span>
              <LayoutTemplate size={18} /> Landing Page &amp; Đăng ký
            </span>
            <span>
              <ScanLine size={18} /> Tại sự kiện
            </span>
            <span>
              <BarChart3 size={18} /> Sau sự kiện
            </span>
          </div>
        </div>
      </section>

      <section
        id="demo"
        className={styles.demo}
        aria-labelledby="demo-heading"
      >
        <div className={styles.container}>
          <div className={styles.demoHeading} data-sc-in>
            <div>
              <p className={styles.eyebrow}>
                <span /> VIDEO GIỚI THIỆU · 1 PHÚT
              </p>
              <h2 id="demo-heading">
                Xem trong một phút.
                <br />
                <span>Từ đăng ký đến lời chào.</span>
              </h2>
            </div>
            <p>
              Landing Page sự kiện, form đăng ký &amp; PayOS, thư mời kèm mã QR,
              check-in tại quầy và báo cáo trực tiếp — trong cùng một nền tảng.
            </p>
          </div>
          <DemoVideoPlayer />
        </div>
      </section>

      <GuestJourney />

      <section
        id="features"
        className={styles.features}
        aria-labelledby="features-heading"
        data-sc-act="flow"
      >
        <div className={styles.container}>
          <div className={styles.featuresHeading} data-sc-in>
            <h2 id="features-heading">
              Một nơi làm việc.
              <br />
              <span>Nhiều việc được gỡ nhẹ.</span>
            </h2>
            <p>
              Từ Landing Page sự kiện gắn tên miền riêng đến hội thảo CME có
              thu phí PayOS, chọn đúng công cụ cho từng khâu tổ chức.
            </p>
          </div>
          <div className={styles.capabilityList}>
            {CAPABILITIES.map(({ icon: Icon, title, text, href }) => (
              <Link
                key={title}
                href={href}
                className={styles.capability}
                data-sc-in
              >
                <Icon size={23} strokeWidth={1.5} />
                <div>
                  <h3>{title}</h3>
                  <p>{text}</p>
                </div>
                <ArrowUpRight size={20} />
              </Link>
            ))}
          </div>
          <div className={styles.connection}>
            <div className={styles.connectionCopy}>
              <span className={styles.connectionIcon}>
                <Heart size={23} strokeWidth={1.5} />
              </span>
              <h3>
                Để người tham dự
                <br />
                trở thành một phần sự kiện.
              </h3>
              <p>
                Tạo trang sự kiện riêng gắn tên miền thương hiệu, gửi lời chúc
                lên màn LED, cùng đội chơi hợp lực hay bốc thăm gian hàng trực
                tiếp.
              </p>
              <div className={styles.toolLinks}>
                <Link href="/admin/events">
                  Thiết kế Landing Page sự kiện <ArrowUpRight size={16} />
                </Link>
                <Link href="/admin/tools/wish-wall">
                  Tường lời chúc <ArrowUpRight size={16} />
                </Link>
                <Link href="/admin/tools/flap">
                  Trò chơi hợp lực <ArrowUpRight size={16} />
                </Link>
                <Link href="/booth-draw">
                  Bốc thăm gian hàng <ArrowUpRight size={16} />
                </Link>
              </div>
            </div>
            <div
              className={styles.wishScene}
              data-sc-reveal="up"
              data-sc-reveal-at="0 0.35"
              role="img"
              aria-label="Minh họa những lời chúc kết nối thành hình trái tim trên màn hình sự kiện"
            >
              <div className={styles.wishDots} aria-hidden="true">
                {Array.from({ length: 32 }, (_, i) => (
                  <i key={i} style={{ "--i": i } as React.CSSProperties} />
                ))}
              </div>
              <Heart
                className={styles.wishHeart}
                size={142}
                strokeWidth={0.7}
                aria-hidden="true"
              />
              <span className={styles.wishOne}>
                Chúc một ngày thật ý nghĩa!
              </span>
              <span className={styles.wishTwo}>Cảm ơn vì đã cùng nhau.</span>
              <span className={styles.wishThree}>
                <Heart size={14} fill="currentColor" /> Kết nối những điều tốt
                đẹp
              </span>
              <span className={styles.wishCaption}>
                Minh họa tường lời chúc
              </span>
            </div>
          </div>
        </div>
      </section>

      <section
        id="games"
        className={styles.games}
        aria-labelledby="games-heading"
      >
        <div className={styles.container}>
          <div className={styles.gamesHeading}>
            <div>
              <p className={styles.eyebrow}>THÊM MỘT CHÚT BẤT NGỜ</p>
              <h2 id="games-heading">
                Đến tham dự.
                <br />
                <span>Ở lại vì hào hứng.</span>
              </h2>
            </div>
            <div className={styles.gamesAside}>
              <p>
                {GAME_MODULES.length} game tương tác sẵn sàng cho những khoảng
                nghỉ đầy kết nối.
              </p>
              <Link className={styles.textLink} href="/games">
                Khám phá thư viện <ArrowUpRight size={18} />
              </Link>
            </div>
          </div>
          <div
            id="home-game-rail"
            className={styles.gameRail}
            aria-label="Game nổi bật"
          >
            {FEATURED.map((game) => (
              <Link
                href={`/games/play?module=${game.id}`}
                key={game.id}
                className={styles.game}
              >
                <div className={styles.gameImage}>
                  {game.cover && (
                    <Image
                      src={game.cover}
                      alt={`Hình ảnh game ${game.name}`}
                      width={560}
                      height={380}
                      sizes="(max-width: 600px) 78vw, (max-width: 1000px) 45vw, 360px"
                    />
                  )}
                  <span className={styles.gamePlay}>
                    <ArrowUpRight size={23} />
                  </span>
                </div>
                <div className={styles.gameTitle}>
                  <h3>{game.name}</h3>
                  <Gamepad2 size={19} />
                </div>
                <p>{GAME_DESCRIPTIONS[game.id]}</p>
              </Link>
            ))}
          </div>
          <GameRailControls railId="home-game-rail" />
        </div>
      </section>

      <section className={styles.closing} aria-labelledby="closing-heading">
        <div className={`${styles.container} ${styles.closingInner}`}>
          <span className={styles.closingSymbol} aria-hidden="true">
            <ArrowDownLeft size={48} strokeWidth={1} />
          </span>
          <h2 id="closing-heading">
            Sự kiện tiếp theo.
            <br />
            <span>Bắt đầu thật gọn.</span>
          </h2>
          <div>
            <p>
              Khởi tạo Landing Page, form đăng ký &amp; PayOS
              <br />
              và chuẩn bị trải nghiệm đón khách chỉn chu.
            </p>
            <AuthStartButton
              className={`${styles.button} ${styles.buttonDark}`}
              iconSize={19}
            />
          </div>
        </div>
      </section>

      <footer className={styles.footer} data-moit-footer="home">
        <div className={`${styles.container} ${styles.footerInner}`}>
          <div className={styles.footerBrand}>
            <Link href="/" className={styles.brand}>
              <QrCode size={23} />
              <span>{legalConfig.brandName}</span>
            </Link>
            <p>
              Công cụ cho người đứng sau
              <br />
              những sự kiện đáng nhớ.
            </p>
          </div>
          <div>
            <h3>Khám phá</h3>
            <a href="#how">Quy trình</a>
            <a href="#features">Giải pháp sự kiện</a>
            <Link href="/games">Thư viện game</Link>
          </div>
          <div>
            <h3>Làm việc</h3>
            <Link href="/admin">Dashboard</Link>
            <Link href="/admin/events">Sự kiện &amp; Landing Page</Link>
            <Link href="/admin/templates">Mẫu email</Link>
            <Link href="/login">Đăng nhập</Link>
          </div>
          <div>
            <h3>Chính sách &amp; Quy định</h3>
            {LEGAL_POLICY_LINKS.map((policy) => (
              <Link key={policy.slug} href={policy.href}>
                {policy.label}
              </Link>
            ))}
          </div>
          <div className={styles.footerContact}>
            <h3>Liên hệ &amp; Hỗ trợ</h3>
            <a href={`mailto:${legalConfig.email}`}>
              {legalConfig.email} <ArrowUpRight size={15} />
            </a>
            {hotlineHref ? (
              <a href={hotlineHref} className={styles.footerHotline}>
                Hotline: {legalConfig.hotline}
              </a>
            ) : (
              <span className={styles.footerHotlineText}>Hotline: {legalConfig.hotline}</span>
            )}
            {legalConfig.companyWebsite ? (
              <a
                href={`https://${legalConfig.companyWebsite.replace(/^https?:\/\//i, "")}`}
                target="_blank"
                rel="noopener noreferrer"
              >
                Website: {legalConfig.companyWebsite.replace(/^https?:\/\//i, "")}
              </a>
            ) : null}
            {legalConfig.facebookUrl ? (
              <a
                href={legalConfig.facebookUrl.startsWith("http") ? legalConfig.facebookUrl : `https://${legalConfig.facebookUrl}`}
                target="_blank"
                rel="noopener noreferrer"
              >
                {legalConfig.facebookUrl.replace(/^https?:\/\//i, "")}
              </a>
            ) : null}
            <span>{legalConfig.workingHours}</span>
          </div>
        </div>

        <div className={`${styles.container} ${styles.footerLegal}`}>
          <div className={styles.footerLegalInfo}>
            <p className={styles.footerLegalOwner}>{legalConfig.ownerName}</p>
            <p>{formatBusinessRegLine(legalConfig)}</p>
            <p>
              Địa chỉ trụ sở: {legalConfig.address} · Người đại diện pháp luật:{" "}
              {legalConfig.representative}
            </p>
          </div>
          {legalConfig.moitNotificationUrl ? (
            <div className={styles.footerMoitBadge}>
              <MoitComplianceBadge config={legalConfig} tone="dark" />
            </div>
          ) : null}
        </div>

        <div className={`${styles.container} ${styles.footerBottom}`}>
          <span>
            © {legalConfig.copyrightYear} {legalConfig.ownerName} · {legalConfig.brandName}
          </span>
          <span>Landing Page. Đăng ký. Đón tiếp. Kết nối.</span>
        </div>
      </footer>
    </main>
  );
}
