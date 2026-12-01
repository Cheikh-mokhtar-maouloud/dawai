-- =====================================================
-- تطبيق الصيدليات - قاعدة البيانات (MySQL 8)
-- =====================================================
-- قاعدة البيانات تُنشأ تلقائياً بواسطة: npm run db:init

-- -----------------------------------------------------
-- 1) المستخدمون (مرضى، صيادلة، أطباء، موصّلون، إدارة)
-- -----------------------------------------------------
CREATE TABLE users (
  id                BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  phone             VARCHAR(20)  NOT NULL UNIQUE,          -- +222XXXXXXXX
  full_name         VARCHAR(120) NOT NULL,
  role              ENUM('patient','pharmacist','doctor','delivery','admin') NOT NULL DEFAULT 'patient',
  password_hash     VARCHAR(255) NULL,                      -- NULL إذا كان الدخول بـ OTP فقط
  preferred_lang    ENUM('ar','fr') NOT NULL DEFAULT 'ar',
  phone_verified_at DATETIME NULL,
  push_token        VARCHAR(255) NULL,                      -- Expo push token
  is_active         BOOLEAN NOT NULL DEFAULT TRUE,
  created_at        DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at        DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
) ENGINE=InnoDB;

-- رموز التحقق من الهاتف (لا نخزّن الرمز نفسه، بل بصمته)
CREATE TABLE phone_verifications (
  id          BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  phone       VARCHAR(20) NOT NULL,
  code_hash   VARCHAR(255) NOT NULL,
  attempts    TINYINT UNSIGNED NOT NULL DEFAULT 0,
  expires_at  DATETIME NOT NULL,
  used_at     DATETIME NULL,
  created_at  DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  INDEX idx_phone (phone, created_at)
) ENGINE=InnoDB;

-- -----------------------------------------------------
-- 2) الصيدليات
-- -----------------------------------------------------
CREATE TABLE pharmacies (
  id              BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  name            VARCHAR(150) NOT NULL,
  license_number  VARCHAR(60)  NOT NULL UNIQUE,            -- رقم الترخيص
  phone           VARCHAR(20)  NOT NULL,
  whatsapp        VARCHAR(20)  NULL,
  district        VARCHAR(80)  NOT NULL,                    -- تفرغ زينة، لكصر، عرفات...
  address_hint    VARCHAR(255) NULL,                        -- "قرب مسجد ..."
  latitude        DECIMAL(9,6) NOT NULL,
  longitude       DECIMAL(9,6) NOT NULL,
  opens_at        TIME NULL,
  closes_at       TIME NULL,
  offers_delivery BOOLEAN NOT NULL DEFAULT FALSE,
  is_verified     BOOLEAN NOT NULL DEFAULT FALSE,           -- تتحقق منه الإدارة يدوياً
  is_active       BOOLEAN NOT NULL DEFAULT TRUE,
  created_at      DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  INDEX idx_district (district),
  INDEX idx_location (latitude, longitude)
) ENGINE=InnoDB;

-- من يعمل في كل صيدلية (صيدلية واحدة قد يكون فيها أكثر من حساب)
CREATE TABLE pharmacy_staff (
  pharmacy_id BIGINT UNSIGNED NOT NULL,
  user_id     BIGINT UNSIGNED NOT NULL,
  staff_role  ENUM('owner','pharmacist','assistant') NOT NULL DEFAULT 'pharmacist',
  PRIMARY KEY (pharmacy_id, user_id),
  FOREIGN KEY (pharmacy_id) REFERENCES pharmacies(id) ON DELETE CASCADE,
  FOREIGN KEY (user_id)     REFERENCES users(id)      ON DELETE CASCADE
) ENGINE=InnoDB;

-- جدول المناوبة (الليل والعطل)
CREATE TABLE duty_shifts (
  id          BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  pharmacy_id BIGINT UNSIGNED NOT NULL,
  starts_at   DATETIME NOT NULL,
  ends_at     DATETIME NOT NULL,
  FOREIGN KEY (pharmacy_id) REFERENCES pharmacies(id) ON DELETE CASCADE,
  INDEX idx_period (starts_at, ends_at)
) ENGINE=InnoDB;

-- -----------------------------------------------------
-- 3) الأطباء (لدليل الأطباء والتحقق من الوصفات)
-- -----------------------------------------------------
CREATE TABLE doctors (
  id            BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  user_id       BIGINT UNSIGNED NULL UNIQUE,                -- NULL إذا لم يسجّل الطبيب في التطبيق بعد
  full_name     VARCHAR(120) NOT NULL,
  specialty     VARCHAR(100) NOT NULL,
  order_number  VARCHAR(50)  NULL UNIQUE,                   -- رقم التسجيل في هيئة الأطباء
  clinic_name   VARCHAR(150) NULL,
  clinic_phone  VARCHAR(20)  NULL,
  district      VARCHAR(80)  NULL,
  is_verified   BOOLEAN NOT NULL DEFAULT FALSE,
  created_at    DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE SET NULL
) ENGINE=InnoDB;

-- -----------------------------------------------------
-- 4) الأدوية
-- -----------------------------------------------------
CREATE TABLE medicines (
  id                    BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  brand_name            VARCHAR(150) NOT NULL,              -- الاسم التجاري
  generic_name          VARCHAR(150) NULL,                  -- المادة الفعالة (DCI)
  form                  VARCHAR(50)  NULL,                  -- أقراص، شراب، حقن...
  strength              VARCHAR(50)  NULL,                  -- 500mg
  requires_prescription BOOLEAN NOT NULL DEFAULT FALSE,
  is_restricted         BOOLEAN NOT NULL DEFAULT FALSE,     -- مؤثرات عقلية وغيرها: ممنوع طلبها عبر التطبيق
  FULLTEXT INDEX ft_names (brand_name, generic_name)
) ENGINE=InnoDB;

-- -----------------------------------------------------
-- 5) الوصفات (صورة الآن، إلكترونية لاحقاً)
-- -----------------------------------------------------
CREATE TABLE prescriptions (
  id                    BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  patient_user_id       BIGINT UNSIGNED NOT NULL,           -- من رفعها
  patient_name          VARCHAR(120) NULL,                  -- اسم المريض كما في الوصفة
  doctor_id             BIGINT UNSIGNED NULL,
  source                ENUM('photo','electronic') NOT NULL,
  image_path            VARCHAR(255) NULL,                  -- مسار في التخزين الخاص، لا رابط عام
  image_hash            CHAR(64) NULL,                      -- SHA-256 لكشف رفع نفس الصورة أكثر من مرة
  public_code           CHAR(12) NULL UNIQUE,               -- رمز QR للوصفة الإلكترونية
  issued_at             DATE NULL,
  expires_at            DATE NULL,
  status                ENUM('active','dispensed','cancelled','expired','flagged') NOT NULL DEFAULT 'active',
  flag_reason           VARCHAR(255) NULL,
  dispensed_pharmacy_id BIGINT UNSIGNED NULL,
  dispensed_at          DATETIME NULL,
  created_at            DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (patient_user_id)       REFERENCES users(id),
  FOREIGN KEY (doctor_id)             REFERENCES doctors(id)    ON DELETE SET NULL,
  FOREIGN KEY (dispensed_pharmacy_id) REFERENCES pharmacies(id) ON DELETE SET NULL,
  INDEX idx_image_hash (image_hash)                         -- ليس UNIQUE: نريد التنبيه لا المنع
) ENGINE=InnoDB;

CREATE TABLE prescription_items (
  id              BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  prescription_id BIGINT UNSIGNED NOT NULL,
  medicine_id     BIGINT UNSIGNED NULL,                     -- NULL إذا لم نجد الدواء في القائمة
  medicine_text   VARCHAR(200) NOT NULL,                    -- الاسم كما كُتب
  dosage          VARCHAR(150) NULL,                        -- "قرص مرتين يومياً"
  quantity        SMALLINT UNSIGNED NULL,
  FOREIGN KEY (prescription_id) REFERENCES prescriptions(id) ON DELETE CASCADE,
  FOREIGN KEY (medicine_id)     REFERENCES medicines(id)     ON DELETE SET NULL
) ENGINE=InnoDB;

-- -----------------------------------------------------
-- 6) طلب البحث عن دواء  ←  ردود الصيدليات
-- -----------------------------------------------------
CREATE TABLE medicine_requests (
  id              BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  user_id         BIGINT UNSIGNED NOT NULL,
  prescription_id BIGINT UNSIGNED NULL,                     -- إذا رفع وصفة
  query_text      VARCHAR(255) NULL,                        -- إذا كتب اسم الدواء
  latitude        DECIMAL(9,6) NULL,
  longitude       DECIMAL(9,6) NULL,
  radius_km       DECIMAL(4,1) NOT NULL DEFAULT 5.0,
  status          ENUM('open','closed','expired') NOT NULL DEFAULT 'open',
  expires_at      DATETIME NOT NULL,                        -- مثلاً بعد ساعتين
  created_at      DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (user_id)         REFERENCES users(id),
  FOREIGN KEY (prescription_id) REFERENCES prescriptions(id) ON DELETE SET NULL,
  INDEX idx_status (status, created_at)
) ENGINE=InnoDB;

CREATE TABLE request_responses (
  id           BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  request_id   BIGINT UNSIGNED NOT NULL,
  pharmacy_id  BIGINT UNSIGNED NOT NULL,
  availability ENUM('available','partial','unavailable') NOT NULL,
  price_mru    DECIMAL(10,2) NULL,                          -- بالأوقية الجديدة
  note         VARCHAR(255) NULL,                           -- "يوجد بديل: ..."
  responded_by BIGINT UNSIGNED NULL,
  responded_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY uq_one_response (request_id, pharmacy_id),
  FOREIGN KEY (request_id)   REFERENCES medicine_requests(id) ON DELETE CASCADE,
  FOREIGN KEY (pharmacy_id)  REFERENCES pharmacies(id),
  FOREIGN KEY (responded_by) REFERENCES users(id) ON DELETE SET NULL
) ENGINE=InnoDB;

-- -----------------------------------------------------
-- 7) الحجز / التوصيل
-- -----------------------------------------------------
CREATE TABLE orders (
  id                BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  request_id        BIGINT UNSIGNED NULL,
  response_id       BIGINT UNSIGNED NULL,
  user_id           BIGINT UNSIGNED NOT NULL,
  pharmacy_id       BIGINT UNSIGNED NOT NULL,
  prescription_id   BIGINT UNSIGNED NULL,
  fulfillment       ENUM('pickup','delivery') NOT NULL DEFAULT 'pickup',
  status            ENUM('pending','confirmed','ready','out_for_delivery',
                         'completed','cancelled','rejected') NOT NULL DEFAULT 'pending',
  handover_code     CHAR(4) NOT NULL,                       -- رمز التسليم: لا يُرسل أبداً للصيدلية، يُعرض للمريض فقط
  original_rx_checked BOOLEAN NOT NULL DEFAULT FALSE,       -- الصيدلي/الموصّل رأى الوصفة الأصلية
  total_mru         DECIMAL(10,2) NULL,
  delivery_fee_mru  DECIMAL(10,2) NULL,
  delivery_address  VARCHAR(255) NULL,
  delivery_lat      DECIMAL(9,6) NULL,
  delivery_lng      DECIMAL(9,6) NULL,
  delivery_user_id  BIGINT UNSIGNED NULL,
  payment_method    ENUM('cash','bankily','masrvi','sedad') NOT NULL DEFAULT 'cash',
  payment_status    ENUM('unpaid','paid','refunded') NOT NULL DEFAULT 'unpaid',
  created_at        DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  completed_at      DATETIME NULL,
  FOREIGN KEY (request_id)       REFERENCES medicine_requests(id) ON DELETE SET NULL,
  FOREIGN KEY (response_id)      REFERENCES request_responses(id) ON DELETE SET NULL,
  FOREIGN KEY (user_id)          REFERENCES users(id),
  FOREIGN KEY (pharmacy_id)      REFERENCES pharmacies(id),
  FOREIGN KEY (prescription_id)  REFERENCES prescriptions(id) ON DELETE SET NULL,
  FOREIGN KEY (delivery_user_id) REFERENCES users(id) ON DELETE SET NULL,
  INDEX idx_pharmacy_status (pharmacy_id, status)
) ENGINE=InnoDB;

-- سجل تغيّر حالة الطلب (مفيد عند الخلافات)
CREATE TABLE order_events (
  id         BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  order_id   BIGINT UNSIGNED NOT NULL,
  status     VARCHAR(30) NOT NULL,
  actor_id   BIGINT UNSIGNED NULL,
  note       VARCHAR(255) NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (order_id) REFERENCES orders(id) ON DELETE CASCADE,
  FOREIGN KEY (actor_id) REFERENCES users(id)  ON DELETE SET NULL
) ENGINE=InnoDB;

-- -----------------------------------------------------
-- استعلام مثال: الصيدليات المناوبة الآن
-- -----------------------------------------------------
-- SELECT p.* FROM pharmacies p
-- JOIN duty_shifts d ON d.pharmacy_id = p.id
-- WHERE NOW() BETWEEN d.starts_at AND d.ends_at AND p.is_active = TRUE;
