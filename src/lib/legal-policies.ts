import {
  formatBusinessRegLine,
  formatWebsiteUrl,
  getLegalConfig,
  LEGAL_POLICY_LINKS,
  type LegalPolicyLink,
  type LegalPolicySlug,
  type SiteLegalConfig,
} from "./legal-config";

export interface LegalPolicySection {
  id: string;
  heading: string;
  paragraphs?: string[];
  bullets?: string[];
}

export interface LegalPolicyDocument {
  slug: LegalPolicySlug;
  title: string;
  subtitle: string;
  legalBasis: string;
  sections: LegalPolicySection[];
}

export function isLegalPolicySlug(value: string): value is LegalPolicySlug {
  return LEGAL_POLICY_LINKS.some((item) => item.slug === value);
}

export function getLegalPolicyLink(slug: LegalPolicySlug): LegalPolicyLink {
  return LEGAL_POLICY_LINKS.find((item) => item.slug === slug) ?? LEGAL_POLICY_LINKS[0];
}

export function getLegalPolicyDocument(
  slug: LegalPolicySlug,
  config: SiteLegalConfig = getLegalConfig(),
): LegalPolicyDocument {
  const siteUrl = formatWebsiteUrl(config.websiteDomain);

  switch (slug) {
    case "dieu-kien-giao-dich":
      return {
        slug,
        title: "Điều kiện giao dịch chung",
        subtitle:
          `Quy định chung về việc đăng ký tham dự hội nghị, khóa đào tạo liên tục (CME) và sử dụng dịch vụ tại website ${siteUrl}.`,
        legalBasis: "Áp dụng theo Nghị định 52/2013/NĐ-CP và Nghị định 85/2021/NĐ-CP về Thương mại điện tử.",
        sections: [
          {
            id: "pham-vi",
            heading: "1. Phạm vi áp dụng và đối tượng",
            paragraphs: [
              `Điều kiện giao dịch chung này áp dụng đối với tất cả cá nhân, đại biểu, báo cáo viên, đơn vị tài trợ và tổ chức (sau đây gọi là "Đại biểu / Khách hàng") khi truy cập, đăng ký tham dự hội nghị, khóa đào tạo liên tục (CME) và thanh toán lệ phí tại website chính thức ${siteUrl} do ${config.ownerName} vận hành.`,
              "Khi hoàn tất biểu mẫu đăng ký và xác nhận gửi thông tin, Đại biểu xác nhận đã đọc, hiểu và đồng ý tuân thủ đầy đủ các điều khoản quy định tại trang này cùng các quy định riêng của Ban Tổ chức hội nghị.",
            ],
          },
          {
            id: "quy-trinh-dang-ky",
            heading: "2. Quy trình đăng ký và xác lập giao dịch",
            bullets: [
              "Bước 1 — Chọn sự kiện & điền thông tin: Đại biểu truy cập trang sự kiện hoặc biểu mẫu đăng ký, cung cấp đầy đủ và chính xác thông tin cá nhân, thông tin chuyên môn và hồ sơ cấp CME (nếu có).",
              "Bước 2 — Lựa chọn hình thức / gói tham dự: Chọn hạng vé hoặc hình thức tham dự (trực tiếp, trực tuyến, đối tượng ưu đãi...) và xem rõ mức lệ phí hiển thị theo thời điểm đăng ký (bao gồm mức ưu đãi đăng ký sớm nếu áp dụng).",
              "Bước 3 — Thanh toán lệ phí (đối với sự kiện có thu phí): Thực hiện thanh toán trực tuyến qua cổng thanh toán hoặc chuyển khoản theo hướng dẫn hệ thống.",
              "Bước 4 — Nhận xác nhận & mã QR check-in: Sau khi hệ thống ghi nhận đăng ký hợp lệ (và xác nhận thanh toán thành công đối với gói có phí), mã QR check-in điện tử được hiển thị trên màn hình và gửi về email đã đăng ký.",
            ],
          },
          {
            id: "trach-nhiem-dai-bieu",
            heading: "3. Quyền và nghĩa vụ của Đại biểu / Khách hàng",
            bullets: [
              "Cung cấp trung thực, chính xác họ tên, chức danh, đơn vị công tác, email, số điện thoại và văn bằng/chứng chỉ (nếu đăng ký CME). Đại biểu chịu trách nhiệm về tính chính xác của thông tin in trên thẻ đại biểu và chứng chỉ.",
              "Bảo mật mã QR check-in cá nhân và xuất trình khi làm thủ tục tham dự tại sự kiện (hoặc truy cập link trực tuyến đúng thông tin đăng ký).",
              "Được đảm bảo đầy đủ quyền lợi theo gói tham dự đã thanh toán và được hỗ trợ giải đáp thắc mắc qua kênh liên hệ chính thức của Ban Tổ chức và đơn vị vận hành.",
            ],
          },
          {
            id: "trach-nhiem-don-vi",
            heading: "4. Quyền và nghĩa vụ của Đơn vị vận hành",
            bullets: [
              `${config.ownerName} đảm bảo hạ tầng kỹ thuật hoạt động ổn định, hiển thị minh bạch thông tin hội nghị, mức lệ phí, thời hạn ưu đãi và các chính sách đi kèm trước khi Đại biểu xác nhận giao dịch.`,
              "Bảo vệ thông tin cá nhân của Đại biểu theo Chính sách bảo mật thông tin cá nhân và pháp luật Việt Nam hiện hành.",
              "Có quyền từ chối hoặc tạm dừng các đăng ký có dấu hiệu giả mạo, trùng lặp không hợp lệ hoặc vi phạm quy định sự kiện, đồng thời thông báo rõ lý do cho Đại biểu.",
            ],
          },
          {
            id: "bat-kha-khang",
            heading: "5. Thay đổi lịch trình và trường hợp bất khả kháng",
            paragraphs: [
              "Trong trường hợp Ban Tổ chức cần điều chỉnh thời gian, địa điểm hoặc hình thức tổ chức (trực tiếp sang trực tuyến) do yêu cầu của cơ quan quản lý hoặc sự kiện bất khả kháng (thiên tai, dịch bệnh...), thông báo chính thức sẽ được gửi tới email/số điện thoại đã đăng ký của Đại biểu kèm phương án bảo lưu hoặc hỗ trợ phù hợp.",
            ],
          },
        ],
      };

    case "thanh-toan":
      return {
        slug,
        title: "Chính sách thanh toán",
        subtitle:
          "Quy định về phương thức thanh toán lệ phí tham dự hội nghị, xác nhận giao dịch tự động và chứng từ/hóa đơn.",
        legalBasis: "Minh bạch hóa quy trình thanh toán trực tuyến theo Nghị định 52/2013/NĐ-CP & tiêu chuẩn cổng thanh toán.",
        sections: [
          {
            id: "phuong-thuc",
            heading: "1. Các phương thức thanh toán được hỗ trợ",
            paragraphs: [
              `Tùy theo cấu hình của từng hạng mục đăng ký trên website chính thức ${siteUrl}, Đại biểu có thể lựa chọn một hoặc nhiều hình thức thanh toán bằng đồng Việt Nam (VNĐ) sau đây:`,
            ],
            bullets: [
              "Thanh toán trực tuyến qua cổng thanh toán VNPAY-QR / PayOS: hỗ trợ quét mã QR trên ứng dụng ngân hàng/ví điện tử (VNPAY-QR, VietQR), thẻ ATM/tài khoản ngân hàng nội địa (Internet Banking) và thẻ thanh toán quốc tế (Visa, Mastercard, JCB — khi cổng thanh toán kích hoạt).",
              "Chuyển khoản ngân hàng trực tiếp theo mã VietQR / thông tin tài khoản thụ hưởng do Ban Tổ chức công bố trên biểu mẫu đăng ký (dành cho hình thức đối soát chuyển khoản trực tiếp hoặc đoàn tài trợ).",
              "Đăng ký miễn phí (0 VNĐ): áp dụng cho các đối tượng khách mời hoặc hạng mục được Ban Tổ chức miễn lệ phí.",
            ],
          },
          {
            id: "gia-va-uu-dai",
            heading: "2. Mức lệ phí và thời điểm áp dụng",
            bullets: [
              "Mức lệ phí tham dự (bao gồm giá ưu đãi đăng ký sớm Early Bird và giá sau mốc ưu đãi nếu có) được hiển thị công khai ngay tại bước chọn gói trước khi xác nhận đăng ký.",
              "Số tiền thanh toán cuối cùng được hệ thống tính toán tự động tại máy chủ theo gói đã chọn và thời điểm khởi tạo giao dịch (theo giờ Việt Nam GMT+7).",
              "Mọi chi phí phát sinh (nếu có từ phía ngân hàng phát hành thẻ của người chuyển) do người thanh toán chịu theo biểu phí của ngân hàng đó; hệ thống không thu phụ phí ẩn ngoài mức lệ phí đã niêm yết.",
            ],
          },
          {
            id: "xac-nhan",
            heading: "3. Xác nhận giao dịch và xử lý thời hạn đơn hàng",
            bullets: [
              "Đối với thanh toán qua cổng PayOS / VNPay: trạng thái giao dịch được đối soát tự động ngay sau khi ngân hàng xác nhận thành công; hệ thống lập tức kích hoạt đăng ký và gửi email kèm mã QR check-in.",
              "Đối với chuyển khoản trực tiếp vào tài khoản Ban Tổ chức: giao dịch ở trạng thái chờ đối soát cho đến khi bộ phận kế toán / Ban Tổ chức xác nhận tiền về tài khoản (thường trong vòng 1–2 ngày làm việc).",
              "Mỗi liên kết thanh toán trực tuyến có thời hạn hiệu lực hiển thị rõ trên màn hình (mặc định 60 phút). Sau khi hết hạn mà chưa thanh toán, Đại biểu có thể mở lại trang sự kiện để tạo giao dịch mới.",
            ],
          },
          {
            id: "hoa-don",
            heading: "4. Chứng từ và hóa đơn tài chính",
            paragraphs: [
              "Chứng từ thu phí / hóa đơn điện tử (đối với các hội nghị có xuất hóa đơn theo quy định của Ban Tổ chức hoặc đơn vị thu hộ) được phát hành theo thông tin đơn vị / mã số thuế mà Đại biểu cung cấp khi đăng ký hoặc gửi yêu cầu qua email Ban Tổ chức trong thời hạn quy định của từng sự kiện.",
            ],
          },
          {
            id: "an-toan-thanh-toan",
            heading: "5. Đảm bảo an toàn giao dịch",
            paragraphs: [
              `Toàn bộ kết nối trên website ${siteUrl} sử dụng giao thức mã hóa HTTPS/TLS. Hệ thống không lưu trữ thông tin thẻ ngân hàng, mật khẩu Internet Banking hay mã OTP của Đại biểu; mọi thao tác xác thực thanh toán được thực hiện trực tiếp tại hạ tầng bảo mật của ngân hàng và tổ chức trung gian thanh toán (VNPAY / PayOS) được Ngân hàng Nhà nước cấp phép.`,
            ],
          },
        ],
      };

    case "giao-nhan":
      return {
        slug,
        title: "Chính sách cung cấp dịch vụ & giao nhận",
        subtitle:
          "Quy định về phương thức bàn giao vé điện tử (mã QR check-in), quyền truy cập trực tuyến và chứng chỉ CME.",
        legalBasis: "Áp dụng cho sản phẩm dịch vụ sự kiện điện tử và tài liệu / chứng chỉ kèm theo.",
        sections: [
          {
            id: "pham-vi-cung-cap",
            heading: "1. Hình thức cung cấp dịch vụ (Vé điện tử / Mã QR)",
            paragraphs: [
              `Dịch vụ đăng ký tham dự hội nghị tại website ${siteUrl} là dịch vụ tổ chức sự kiện và cung cấp vé điện tử (không phát sinh vận chuyển hàng hóa vật lý khi đăng ký vé).`,
            ],
            bullets: [
              "Ngay sau khi hoàn tất đăng ký hợp lệ (hoặc ngay khi thanh toán được xác nhận thành công đối với gói có thu phí), hệ thống tự động cấp mã QR check-in định danh cho từng Đại biểu.",
              "Thời gian bàn giao vé điện tử: tức thời trên màn hình xác nhận và gửi tự động tới địa chỉ email đăng ký trong vòng 01–05 phút.",
              "Trường hợp không thấy email trong hộp thư đến, Đại biểu vui lòng kiểm tra thư mục Spam/Quảng cáo hoặc liên hệ bộ phận hỗ trợ để được gửi lại mã QR miễn phí.",
            ],
          },
          {
            id: "su-dung-tai-su-kien",
            heading: "2. Xác nhận tham dự trực tiếp & trực tuyến",
            bullets: [
              "Hội nghị trực tiếp: Đại biểu xuất trình mã QR điện tử (trên điện thoại hoặc bản in) tại quầy đón tiếp để check-in vào hội trường, nhận tài liệu và tham gia các phiên theo quyền lợi gói đã đăng ký.",
              "Hội nghị trực tuyến: Liên kết tham dự (Zoom/nền tảng trực tuyến) và hướng dẫn đăng nhập được gửi qua email trước giờ khai mạc theo lịch thông báo của Ban Tổ chức.",
            ],
          },
          {
            id: "giao-nhan-cme",
            heading: "3. Bàn giao chứng nhận / chứng chỉ đào tạo liên tục (CME)",
            bullets: [
              "Chứng chỉ CME chỉ được cấp khi Đại biểu đáp ứng đầy đủ điều kiện chuyên môn do Ban Tổ chức và Hội chuyên ngành công bố (thời lượng tham dự tối thiểu, bài kiểm tra post-test và hồ sơ văn bằng hợp lệ).",
              "Bản điện tử (PDF) được gửi qua email hoặc cổng tra cứu của Ban Tổ chức; bản giấy (nếu hội nghị có phát hành bản cứng) được trao trực tiếp tại hội nghị hoặc gửi chuyển phát qua đơn vị bưu chính tới địa chỉ nhận thư Đại biểu đã khai báo.",
              "Thời gian bàn giao chứng chỉ (thường từ 15–45 ngày làm việc sau khi bế mạc hội nghị) tuân theo tiến độ thẩm định và cấp phôi của đơn vị cấp chứng chỉ chuyên môn.",
            ],
          },
          {
            id: "ho-tro-giao-nhan",
            heading: "4. Trách nhiệm hỗ trợ khi có sự cố kỹ thuật",
            paragraphs: [
              `Nếu Đại biểu đã thanh toán thành công nhưng chưa nhận được mã QR sau 15 phút hoặc cần hỗ trợ điều chỉnh địa chỉ nhận chứng chỉ, vui lòng liên hệ email ${config.email} hoặc hotline ${config.hotline} kèm ảnh chụp biên lai giao dịch để được xử lý kịp thời.`,
            ],
          },
        ],
      };

    case "hoan-huy":
      return {
        slug,
        title: "Chính sách hoàn hủy & giải quyết khiếu nại",
        subtitle:
          "Quy định về điều chỉnh thông tin đăng ký, hoàn hủy lệ phí, xử lý giao dịch lỗi và cơ chế tiếp nhận khiếu nại.",
        legalBasis: "Bảo vệ quyền lợi người tiêu dùng và minh bạch cơ chế xử lý tranh chấp theo NĐ 52/2013/NĐ-CP.",
        sections: [
          {
            id: "chinh-sua-thong-tin",
            heading: "1. Điều chỉnh thông tin & chuyển đổi suất tham dự",
            bullets: [
              "Đại biểu được hỗ trợ miễn phí việc đính chính sai sót chính tả (họ tên, chức danh, đơn vị công tác, email nhận QR) trước ngày hội nghị diễn ra theo mốc thông báo của từng Ban Tổ chức.",
              "Yêu cầu chuyển nhượng suất tham dự cho đồng nghiệp hoặc đổi hình thức tham dự (trực tiếp ↔ trực tuyến) được xem xét theo quy định cụ thể của từng hội nghị; phần chênh lệch lệ phí (nếu nâng hạng) sẽ được bổ sung trước khi cấp mã QR mới.",
            ],
          },
          {
            id: "hoan-huy-le-phi",
            heading: "2. Chính sách hoàn / hủy lệ phí tham dự",
            bullets: [
              "Trường hợp đăng ký đã hoàn tất thanh toán và cấp suất tham dự: việc hoàn/hủy lệ phí tuân thủ quy định riêng được công bố rõ trên trang đăng ký của từng hội nghị (ví dụ: không hoàn lệ phí đối với trường hợp Đại biểu tự hủy sát ngày hoặc không đủ điều kiện cấp CME do không hoàn thành thời lượng/post-test).",
              "Trường hợp lỗi kỹ thuật hoặc thanh toán trùng lặp: nếu Đại biểu bị trừ tiền 02 lần cho cùng 01 đăng ký, chuyển sai/thừa số tiền do lỗi hệ thống, hoặc sự kiện bị Ban Tổ chức hủy bỏ hoàn toàn không tổ chức lại, Đại biểu được hoàn 100% số tiền dư/lỗi sau khi hoàn tất đối soát.",
              "Thời gian tra soát và hoàn tiền: bộ phận hỗ trợ xác minh trong vòng 03–07 ngày làm việc kể từ khi nhận đủ chứng từ; tiền hoàn được chuyển về đúng tài khoản/thẻ đã thanh toán trong vòng 05–15 ngày làm việc tùy quy trình của ngân hàng phát hành.",
            ],
          },
          {
            id: "quy-trinh-khieu-nai",
            heading: "3. Cơ chế tiếp nhận và giải quyết khiếu nại",
            paragraphs: [
              "Mọi phản ánh, thắc mắc hoặc khiếu nại liên quan đến giao dịch đăng ký, thanh toán và dịch vụ sự kiện được tiếp nhận trực tiếp qua các kênh chính thức sau:",
            ],
            bullets: [
              `Đơn vị tiếp nhận: ${config.ownerName}`,
              `Website chính thức: ${siteUrl}`,
              `Địa chỉ: ${config.address}`,
              `Hotline: ${config.hotline} (${config.workingHours})`,
              `Email tiếp nhận khiếu nại: ${config.email}`,
            ],
          },
          {
            id: "cac-buoc-xu-ly",
            heading: "4. Quy trình xử lý khiếu nại (03 bước)",
            bullets: [
              "Bước 1 — Tiếp nhận: Ghi nhận yêu cầu qua email/hotline và phản hồi xác nhận đã tiếp nhận trong vòng 24 giờ làm việc.",
              "Bước 2 — Xác minh & đối soát: Phối hợp cùng Ban Tổ chức sự kiện và đối tác cổng thanh toán/ngân hàng kiểm tra dữ liệu giao dịch trong 03–05 ngày làm việc.",
              "Bước 3 — Giải quyết & phản hồi: Thông báo kết quả bằng văn bản/email và thực hiện khắc phục, cấp lại mã QR hoặc hoàn tiền (nếu thuộc diện hoàn). Trường hợp hai bên không đạt được thỏa thuận qua thương lượng, tranh chấp được giải quyết theo quy định của pháp luật Việt Nam tại cơ quan có thẩm quyền.",
            ],
          },
        ],
      };

    case "bao-mat":
      return {
        slug,
        title: "Chính sách bảo mật thông tin cá nhân",
        subtitle:
          "Cam kết minh bạch về thu thập, sử dụng, lưu trữ và bảo vệ dữ liệu cá nhân của Đại biểu và Khách hàng.",
        legalBasis:
          "Ban hành theo Điều 68–73 Nghị định 52/2013/NĐ-CP và Nghị định 13/2023/NĐ-CP về Bảo vệ dữ liệu cá nhân.",
        sections: [
          {
            id: "muc-dich-thu-thap",
            heading: "1. Mục đích và phạm vi thu thập thông tin",
            paragraphs: [
              `Khi Đại biểu truy cập và đăng ký tham dự hội nghị tại website chính thức ${siteUrl} (do ${config.ownerName} vận hành), hệ thống chỉ thu thập các thông tin cần thiết do chính Đại biểu tự nguyện cung cấp theo yêu cầu của biểu mẫu, bao gồm:`,
            ],
            bullets: [
              "Thông tin định danh & liên hệ: họ và tên, chức danh/học vị, giới tính, ngày tháng năm sinh, địa chỉ email, số điện thoại, địa chỉ nhận thư, đơn vị công tác.",
              "Thông tin hồ sơ chuyên môn & tham dự: lựa chọn gói/phiên tham dự, ảnh văn bằng/chứng chỉ hành nghề (khi sự kiện yêu cầu cấp CME), chữ ký xác nhận hoặc ảnh khuôn mặt (chỉ khi Đại biểu tự nguyện sử dụng tính năng check-in VIP).",
              "Thông tin đối soát thanh toán: mã đơn hàng, số tiền, trạng thái thanh toán và thông tin sao kê tham chiếu do cổng thanh toán/ngân hàng trả về (không bao gồm mật khẩu ngân hàng hay mã bảo mật CVV/OTP).",
            ],
          },
          {
            id: "pham-vi-su-dung",
            heading: "2. Phạm vi sử dụng thông tin",
            bullets: [
              "Xác nhận đăng ký, khởi tạo và gửi mã QR check-in điện tử, thẻ đại biểu và liên kết tham dự trực tuyến.",
              "Kiểm tra trùng lặp đăng ký, quản lý điểm danh theo phiên hội thảo/Gala và hỗ trợ đối soát thanh toán.",
              "Lập danh sách tổng hợp phục vụ công tác cấp chứng chỉ đào tạo liên tục (CME) và gửi thông báo quan trọng liên quan trực tiếp đến sự kiện đã đăng ký.",
              "Giải đáp thắc mắc, xử lý khiếu nại và thực hiện nghĩa vụ cung cấp thông tin khi có yêu cầu hợp pháp từ cơ quan nhà nước có thẩm quyền.",
            ],
          },
          {
            id: "thoi-gian-luu-tru",
            heading: "3. Thời gian lưu trữ thông tin",
            paragraphs: [
              "Dữ liệu đăng ký và lịch sử tham dự được lưu trữ an toàn trên hệ thống máy chủ có phân quyền kiểm soát truy cập trong suốt thời gian tổ chức sự kiện, phục vụ hậu kiểm/cấp chứng chỉ CME và nghĩa vụ lưu trữ chứng từ kế toán theo quy định pháp luật, hoặc cho đến khi Đại biểu gửi yêu cầu xóa dữ liệu hợp lệ (trong phạm vi pháp luật cho phép).",
            ],
          },
          {
            id: "doi-tuong-tiep-can",
            heading: "4. Những người hoặc tổ chức có thể được tiếp cận thông tin",
            bullets: [
              `Đội ngũ vận hành kỹ thuật và chăm sóc khách hàng được ủy quyền của ${config.ownerName}.`,
              "Ban Tổ chức hội nghị / Hội chuyên ngành là chủ trì sự kiện mà Đại biểu trực tiếp đăng ký tham dự (để làm công tác đón tiếp, điểm danh và cấp CME).",
              "Đối tác cung cấp hạ tầng gửi email xác nhận và tổ chức trung gian thanh toán (PayOS / VNPay / ngân hàng) trong phạm vi tối thiểu cần thiết để hoàn tất giao dịch.",
              "Cơ quan quản lý nhà nước có thẩm quyền khi có yêu cầu bằng văn bản theo quy định pháp luật.",
            ],
          },
          {
            id: "don-vi-quan-ly",
            heading: "5. Địa chỉ của đơn vị thu thập và quản lý thông tin cá nhân",
            bullets: [
              `Tên đơn vị: ${config.ownerName}`,
              formatBusinessRegLine(config),
              `Website áp dụng: ${siteUrl}`,
              `Địa chỉ trụ sở: ${config.address}`,
              `Người đại diện pháp luật: ${config.representative}`,
              `Hotline hỗ trợ: ${config.hotline}`,
              `Email: ${config.email}`,
              ...(config.companyWebsite ? [`Website doanh nghiệp: ${config.companyWebsite}`] : []),
            ],
          },
          {
            id: "phuong-thuc-chinh-sua",
            heading: "6. Phương thức và công cụ để người dùng tiếp cận, chỉnh sửa hoặc xóa dữ liệu",
            paragraphs: [
              `Đại biểu có quyền yêu cầu kiểm tra, cập nhật, đính chính hoặc xóa thông tin cá nhân của mình bất kỳ lúc nào bằng cách gửi yêu cầu từ email đã đăng ký tới ${config.email} hoặc gọi hotline ${config.hotline}. Đơn vị quản lý sẽ xác minh chủ thể và thực hiện điều chỉnh trong vòng 03 ngày làm việc.`,
            ],
          },
          {
            id: "cam-ket-bao-mat",
            heading: "7. Cam kết bảo mật và giải quyết khiếu nại về dữ liệu cá nhân",
            bullets: [
              "Cam kết không bán, trao đổi hay chia sẻ dữ liệu cá nhân của Đại biểu cho bên thứ ba vì mục đích thương mại trái phép.",
              `Áp dụng mã hóa đường truyền HTTPS/TLS trên toàn bộ website ${siteUrl}, phân quyền truy cập theo vai trò (RBAC) và kiểm soát bảo mật định kỳ để ngăn chặn truy cập trái phép.`,
              `Mọi khiếu nại liên quan đến việc dữ liệu cá nhân bị sử dụng sai mục đích hoặc vượt phạm vi đã thông báo xin gửi về ${config.email} hoặc hotline ${config.hotline}; chúng tôi cam kết tiếp nhận và xử lý trong vòng 48 giờ làm việc.`,
            ],
          },
        ],
      };
  }
}
