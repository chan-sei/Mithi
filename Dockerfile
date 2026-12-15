FROM node:22-alpine AS frontend
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY index.html vite.config.js postcss.config.js tailwind.config.js ./
COPY src ./src
COPY public ./public
ENV VITE_API_URL=/api
RUN npm run build

FROM php:8.3-apache
RUN apt-get update && apt-get install -y --no-install-recommends ca-certificates libonig-dev libcurl4-openssl-dev \
    && docker-php-ext-install pdo_mysql mbstring curl \
    && rm -rf /var/lib/apt/lists/* \
    && sed -i 's/Listen 80/Listen 10000/' /etc/apache2/ports.conf \
    && a2enmod rewrite headers setenvif
COPY deploy/apache.conf /etc/apache2/sites-available/000-default.conf
COPY --from=frontend /app/dist /var/www/mithi/frontend
COPY backend-php /var/www/mithi/backend-php
COPY staff-portal /var/www/mithi/staff-portal
EXPOSE 10000
