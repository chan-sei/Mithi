FROM php:8.3-apache

RUN apt-get update && apt-get install -y --no-install-recommends ca-certificates libonig-dev \
    && docker-php-ext-install pdo_mysql mbstring \
    && rm -rf /var/lib/apt/lists/*

RUN sed -i 's/Listen 80/Listen 10000/' /etc/apache2/ports.conf \
    && a2enmod headers setenvif \
    && rm /etc/apache2/sites-enabled/000-default.conf

COPY staff-portal/apache.conf /etc/apache2/sites-enabled/mithi-portal.conf
COPY staff-portal /var/www/mithi/staff-portal
COPY backend-php/PaymentManagement.php backend-php/isrgrootx1.pem /var/www/mithi/backend-php/

EXPOSE 10000
