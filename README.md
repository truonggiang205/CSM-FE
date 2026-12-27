# 🛒 CSM-FE: Giao diện web hệ thống quản lý chuỗi cửa hàng tiện lợi

> **CSM (Convenience Store Management)** là đồ án tốt nghiệp (Tiểu luận chuyên ngành) của **Nhóm 04**.
> Repo này là **frontend** gồm hai phần trong cùng một ứng dụng: **website mua sắm cho khách hàng** và **trang quản trị** cho quản trị viên, quản lý chi nhánh và nhân viên.

Backend (NestJS microservices) nằm ở repo **[CSM-BE](https://github.com/truonggiang205/CSM-BE)**.

[![CI Frontend](https://github.com/truonggiang205/CSM-FE/actions/workflows/ci.yml/badge.svg)](https://github.com/truonggiang205/CSM-FE/actions/workflows/ci.yml)

---

## 📑 Mục lục

1. [Tính năng chính](#-1-tính-năng-chính)
2. [Kiến trúc](#️-2-kiến-trúc)
3. [Công nghệ sử dụng](#-3-công-nghệ-sử-dụng)
4. [Cài đặt và chạy](#-4-cài-đặt-và-chạy)
5. [Tài khoản demo](#-5-tài-khoản-demo)
6. [Kiểm thử, lint và CI](#-6-kiểm-thử-lint-và-ci)
7. [Cấu trúc thư mục](#-7-cấu-trúc-thư-mục)
8. [Bản đồ trang](#️-8-bản-đồ-trang)
9. [Tài liệu liên quan](#-9-tài-liệu-liên-quan)

---

## ✨ 1. Tính năng chính

### 🛍️ Website khách hàng
- Trang chủ tuỳ biến được từ trang quản trị: banner, popup khuyến mãi, thanh thông báo chạy chữ, khu "CSM chọn", sản phẩm nổi bật.
- Danh sách và chi tiết sản phẩm (mô tả, bảo quản, thông tin chi tiết), tìm kiếm, lọc theo danh mục, sản phẩm yêu thích.
- **Chọn chi nhánh** gần nhất theo vị trí, xem còn hàng hay hết hàng tại chi nhánh đã chọn.
- Ưu đãi: **Giờ Vàng (Flash Sale)** có đồng hồ đếm ngược, **combo**, **voucher**, vòng quay may mắn.
- Giỏ hàng có mốc freeship, kiểm tra giới hạn mua, đồng bộ giá Flash Sale; thanh toán **COD / MoMo / ZaloPay** (MoMo sandbox trả bằng ví hoặc thẻ ATM, ZaloPay mô phỏng; MoMo chưa cấu hình thì dùng trang mô phỏng).
- Đăng ký có **xác thực email bằng mã OTP**, đăng nhập, quên mật khẩu, hồ sơ cá nhân và ảnh đại diện.
- Theo dõi đơn hàng của mình, huỷ đơn chưa thanh toán, đánh giá đơn đã giao.

### 🧑‍💼 Trang quản trị `/admin`
| Chức năng | ADMIN | Quản lý chi nhánh | Nhân viên |
| :--- | :---: | :---: | :---: |
| Dashboard vận hành, cảnh báo kho | ✓ | ✓ (chi nhánh mình) | ✓ (chi nhánh mình) |
| Xử lý đơn: duyệt, đóng gói, giao kèm ảnh minh chứng, thu tiền COD khi giao xong | ✓ | ✓ | ✓ |
| Xem tồn kho, cảnh báo sắp hết hàng | ✓ | ✓ | ✓ (chỉ xem) |
| Nhập hàng vào kho chi nhánh | ✓ | ✗ | ✗ |
| Dòng tiền về công ty | ✓ (xác nhận đã nhận tiền COD) | ✓ (chỉ xem chi nhánh mình) | ✗ |
| Tuỳ biến trang chủ (storefront) | ✓ | ✓ | ✗ |
| Sản phẩm, chi nhánh, người dùng, cài đặt cửa hàng | ✓ | ✗ | ✗ |
| Voucher, Giờ Vàng, combo (suất theo từng chi nhánh) | ✓ | ✗ | ✗ |

Giao diện responsive cho máy tính và điện thoại, có thanh điều hướng thu gọn, bộ lọc, phân trang, hộp thoại xác nhận và thông báo toast.

---

## 🏗️ 2. Kiến trúc

```
Trình duyệt
   │
   ▼
React SPA (Vite)  ── routes/  ──►  layouts (PublicLayout, AdminLayout) + ProtectedRoute theo vai trò
   │
   ├── modules/<tính năng>/pages, components     # Mỗi nghiệp vụ là một module
   ├── React Query                                # Gọi API, cache, tự làm mới dữ liệu
   ├── Zustand store                              # Đăng nhập, giỏ hàng, chi nhánh, wishlist, toast
   └── api/*.ts (axios apiClient)                 # Gắn access token, tự refresh khi hết hạn
   │
   ▼  HTTP  VITE_API_URL (mặc định http://localhost:8000/api/v1)
API Gateway của CSM-BE
```

Khi build production, Vite xuất file tĩnh vào `dist/` và **Nginx** phục vụ trong Docker (xem `Dockerfile`, `nginx.conf`).

---

## 🧰 3. Công nghệ sử dụng

| Nhóm | Công nghệ |
| :--- | :--- |
| Nền tảng | **React 18**, **TypeScript 5**, **Vite 5** |
| Giao diện | **Tailwind CSS 3**, Radix UI (Slot), class-variance-authority, lucide-react, Framer Motion |
| Định tuyến | React Router 6 |
| Dữ liệu | **TanStack React Query 5**, axios |
| Trạng thái | **Zustand 5** |
| Biểu đồ | Recharts |
| Kiểm thử | **Playwright** |
| Chất lượng mã | ESLint (typescript-eslint, react-hooks), `tsc --noEmit`, Gitleaks |
| Triển khai | Docker (multi-stage) + Nginx, GitHub Actions |

---

## 🚀 4. Cài đặt và chạy

### 4.1. Yêu cầu
- **Node.js 20+** (CI dùng Node 22) và npm.
- Backend **CSM-BE đang chạy** (API Gateway ở cổng 8000). Xem hướng dẫn trong README của CSM-BE.

### 4.2. Chạy chế độ dev

```bash
git clone https://github.com/truonggiang205/CSM-FE.git
cd CSM-FE
npm install
cp .env.example .env        # PowerShell: Copy-Item .env.example .env
npm run dev                 # http://localhost:3000
```

FE chỉ cần một biến `VITE_API_URL` (mặc định `http://localhost:8000/api/v1`). Bỏ qua bước tạo `.env` thì FE vẫn chạy với giá trị mặc định này. Sửa `.env` xong phải chạy lại `npm run dev`.

> 🔐 Mọi biến `VITE_*` đều bị nhúng công khai vào bundle trình duyệt, nên **không đặt secret hay mật khẩu** vào `.env` của FE. Chỉ `.env.example` được commit.

### 4.3. Chạy cùng toàn bộ hệ thống bằng Docker
Clone **CSM-FE cạnh CSM-BE** (cùng thư mục cha, đúng tên thư mục). Trong CSM-BE chạy:

```bash
docker compose up -d --build
```

Docker Compose của CSM-BE sẽ build image frontend từ `../CSM-FE` và mở ở http://localhost:3000.

### 4.4. Build production

```bash
npm run build      # tsc -b && vite build, kết quả nằm trong dist/
npm run preview    # xem thử bản build
```

---

## 👤 5. Tài khoản demo

Tài khoản do backend tạo khi chạy `npm run seed` trong CSM-BE (giá trị mặc định của `.env.example`, chỉ dùng cho demo local):

| Email | Mật khẩu | Vai trò |
| :--- | :--- | :--- |
| `admin@csm.vn` | `Admin@123456` | Quản trị viên |
| `manager.q1@csm.vn` | `Manager@123456` | Quản lý chi nhánh Quận 1 |
| `staff.q1@csm.vn` | `Staff@123456` | Nhân viên chi nhánh Quận 1 |
| `customer@csm.vn` | `Customer@123456` | Khách hàng |

Nếu đăng nhập sai, mật khẩu đúng là giá trị `SEED_*_PASSWORD` trong `.env` của **CSM-BE**.

---

## 🧪 6. Kiểm thử, lint và CI

```bash
npm run lint           # kiểm tra kiểu TypeScript (tsc --noEmit)
npm run lint:eslint    # ESLint
npm run build          # typecheck + build production
npm run test:mapper    # kiểm tra hàm chuyển đổi dữ liệu sản phẩm
```

### Kiểm thử end-to-end bằng Playwright
Cần **CSM-BE và CSM-FE đang chạy**. Playwright không đọc file `.env`, hãy đặt biến trong terminal (mật khẩu phải khớp `.env` của CSM-BE lúc seed):

```powershell
# PowerShell
npx playwright install chromium     # chỉ lần đầu
$env:SEED_ADMIN_PASSWORD="Admin@123456"; $env:SEED_MANAGER_PASSWORD="Manager@123456"; $env:SEED_CUSTOMER_PASSWORD="Customer@123456"
npx playwright test                       # chạy tất cả
npx playwright test tests/auth-flow.spec.ts   # chạy một file
```

Các bộ test trong `tests/`: luồng đăng nhập/đăng ký/quên mật khẩu, luồng mua hàng E2E, voucher, tranh chấp suất combo, giao diện trang quản trị, hàm mapper. Có thể đổi địa chỉ bằng `E2E_BASE_URL` và `E2E_GATEWAY_URL`.

### CI (GitHub Actions)
Workflow [`.github/workflows/ci.yml`](.github/workflows/ci.yml) chạy khi push hoặc mở PR vào `main` và `UI`:
1. **ESLint**, **typecheck và build production**; báo cáo lưu thành artifact `frontend-reports`.
2. **Gitleaks** quét secret trên toàn bộ lịch sử commit.

**Quy trình nhánh:** mọi thay đổi tạo PR vào `UI` và được kiểm thử ở đó trước, sau đó mới release `UI → main`.

---

## 📁 7. Cấu trúc thư mục

```
CSM-FE/
├── src/
│   ├── api/              # apiClient (axios + refresh token) và API theo nghiệp vụ: auth, product, order, inventory, discount…
│   ├── components/
│   │   ├── ui/           # Thành phần giao diện dùng chung: Button, Input, Card, Pagination, ConfirmDialog…
│   │   ├── admin/        # PageHeader, FilterTabs, RowActionsMenu, EmptyState…
│   │   ├── storefront/   # AccountMenu, AnnouncementBar, PromoPopup, PromoBannerStrip…
│   │   └── branch/       # BranchSelector
│   ├── modules/          # Mỗi nghiệp vụ một module (pages/, components/, utils/)
│   │   ├── auth/  home/  products/  cart/  checkout/  orders/
│   │   ├── discounts/  inventory/  branches/  customers/
│   │   └── dashboard/  storefront/  settings/  common/
│   ├── layouts/          # PublicLayout (khách), AdminLayout (quản trị)
│   ├── routes/           # Khai báo route và ProtectedRoute theo vai trò
│   ├── store/            # Zustand: auth, cart, branch, wishlist, toast
│   ├── hooks/            # useStoreSettings, useStorefront, useFlashSaleCountdown, useCartLimits…
│   ├── lib/              # Tiện ích: queryClient, định dạng ngày giờ, tồn kho, trạng thái khuyến mãi…
│   └── types/            # Kiểu dữ liệu dùng chung
├── tests/                # Playwright spec
├── scripts/              # Script kiểm tra mapper, chụp màn hình, kiểm tra locator
├── docs/                 # Coding convention, ảnh trước/sau khi cải tiến UI, kịch bản demo
├── design-system.md      # Quy ước màu sắc, chữ, khoảng cách
├── Dockerfile, nginx.conf
├── vite.config.ts, tailwind.config.js, playwright.config.ts
└── .env.example
```

---

## 🗺️ 8. Bản đồ trang

| Khu vực | Đường dẫn |
| :--- | :--- |
| Công khai | `/`, `/products`, `/products/:id`, `/deals`, `/discounts`, `/combos`, `/explore`, `/cart`, `/checkout`, `/login`, `/register`, `/forgot-password` |
| Khách đã đăng nhập | `/orders`, `/orders/:id`, `/profile` |
| Quản trị (nhân viên trở lên) | `/admin`, `/admin/orders`, `/admin/inventory`, `/admin/inventory/alerts`, `/admin/profile` |
| Quản lý chi nhánh trở lên | `/admin/cash`, `/admin/storefront` |
| Chỉ ADMIN | `/admin/inventory/restock`, `/admin/products`, `/admin/branches`, `/admin/customers`, `/admin/settings`, `/admin/vouchers`, `/admin/flash-sales`, `/admin/combos` |

---

## 📎 9. Tài liệu liên quan

- [docs/CODING_CONVENTION.md](docs/CODING_CONVENTION.md): quy ước viết mã
- [design-system.md](design-system.md): hệ thống thiết kế giao diện
- [docs/kich-ban-demo-5-phut.md](docs/kich-ban-demo-5-phut.md): kịch bản demo
- Backend, tài liệu API, phân quyền: [CSM-BE](https://github.com/truonggiang205/CSM-BE)

---

<p align="center">Đồ án Tiểu luận chuyên ngành · Nhóm 04 · 2026</p>
