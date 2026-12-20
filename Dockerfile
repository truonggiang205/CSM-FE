# Stage 1: Build Frontend
FROM node:20-alpine AS builder

WORKDIR /app

COPY package*.json ./
RUN npm ci

COPY . .
# URL API mà trình duyệt gọi. Mặc định giữ như cũ (chạy local qua docker-compose của CSM-BE).
# Bản deploy VPS build với VITE_API_URL=/api/v1: FE và API chung tên miền (Caddy chia đường dẫn),
# nên 1 image dùng được cho mọi tên miền.
ARG VITE_API_URL=http://localhost:8000/api/v1
ENV VITE_API_URL=${VITE_API_URL}
RUN npm run build

# Stage 2: Serve with Nginx
FROM nginx:alpine AS runner

COPY --from=builder /app/dist /usr/share/nginx/html
COPY nginx.conf /etc/nginx/conf.d/default.conf

EXPOSE 80

CMD ["nginx", "-g", "daemon off;"]
