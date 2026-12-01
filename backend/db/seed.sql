-- =====================================================
-- بيانات تجريبية (كل الأسماء وهمية للاختبار فقط)
-- =====================================================

-- الأدوية (is_restricted = 1 : ممنوع طلبها عبر التطبيق)
INSERT INTO medicines (brand_name, generic_name, form, strength, requires_prescription, is_restricted) VALUES
('Doliprane',   'Paracetamol',            'أقراص', '1000mg', 0, 0),
('Efferalgan',  'Paracetamol',            'أقراص فوارة', '500mg', 0, 0),
('Amoxil',      'Amoxicilline',           'كبسولات', '500mg', 1, 0),
('Augmentin',   'Amoxicilline/Acide clavulanique', 'أقراص', '1g', 1, 0),
('Glucophage',  'Metformine',             'أقراص', '850mg', 1, 0),
('Amlor',       'Amlodipine',             'كبسولات', '5mg', 1, 0),
('Ventoline',   'Salbutamol',             'بخاخ', '100µg', 1, 0),
('Spasfon',     'Phloroglucinol',         'أقراص', '80mg', 0, 0),
('Coartem',     'Artemether/Lumefantrine','أقراص', '20/120mg', 1, 0),
('Smecta',      'Diosmectite',            'أكياس', '3g', 0, 0),
('Flagyl',      'Metronidazole',          'أقراص', '500mg', 1, 0),
('Tramadol',    'Tramadol',               'كبسولات', '50mg', 1, 1),
('Valium',      'Diazepam',               'أقراص', '10mg', 1, 1),
('Rivotril',    'Clonazepam',             'أقراص', '2mg', 1, 1),
('Lyrica',      'Pregabaline',            'كبسولات', '150mg', 1, 1),
('Artane',      'Trihexyphenidyle',       'أقراص', '5mg', 1, 1);

-- صيدليات تجريبية في نواكشوط
INSERT INTO pharmacies (name, license_number, phone, whatsapp, district, address_hint, latitude, longitude, opens_at, closes_at, offers_delivery, is_verified) VALUES
('صيدلية النور (تجريبية)',    'PH-TEST-001', '+22220000001', '+22220000001', 'تفرغ زينة', 'قرب ملتقى مدريد',      18.0995, -15.9785, '08:00', '23:00', 1, 1),
('صيدلية الشفاء (تجريبية)',   'PH-TEST-002', '+22220000002', '+22220000002', 'لكصر',      'قرب السوق',            18.1060, -15.9570, '08:30', '22:00', 0, 1),
('صيدلية السلام (تجريبية)',   'PH-TEST-003', '+22220000003', NULL,           'عرفات',     'شارع المستشفى',        18.0520, -15.9500, '08:00', '02:00', 1, 1),
('صيدلية الأمل (تجريبية)',    'PH-TEST-004', '+22220000004', '+22220000004', 'الميناء',   'قرب المحطة',           18.0400, -15.9790, '09:00', '21:00', 0, 1),
('صيدلية الرحمة (تجريبية)',   'PH-TEST-005', '+22220000005', NULL,           'دار النعيم','قرب المسجد الكبير',     18.1150, -15.9300, '08:00', '22:30', 1, 0);

-- مناوبة اليوم والغد لصيدليتين
INSERT INTO duty_shifts (pharmacy_id, starts_at, ends_at) VALUES
(1, CONCAT(CURDATE(), ' 00:00:00'), CONCAT(CURDATE() + INTERVAL 1 DAY, ' 08:00:00')),
(3, CONCAT(CURDATE(), ' 00:00:00'), CONCAT(CURDATE() + INTERVAL 2 DAY, ' 08:00:00'));

-- أطباء تجريبيون
INSERT INTO doctors (full_name, specialty, order_number, clinic_name, clinic_phone, district, is_verified) VALUES
('د. أحمد (تجريبي)',  'طب عام',        'OM-TEST-101', 'عيادة الصحة (تجريبية)',  '+22230000001', 'تفرغ زينة', 1),
('د. فاطمة (تجريبية)','طب الأطفال',    'OM-TEST-102', 'عيادة الطفل (تجريبية)',  '+22230000002', 'لكصر',      1),
('د. محمد (تجريبي)',  'أمراض القلب',   'OM-TEST-103', 'مركز القلب (تجريبي)',    '+22230000003', 'تفرغ زينة', 1),
('د. مريم (تجريبية)', 'أمراض النساء',  'OM-TEST-104', 'عيادة الأمومة (تجريبية)','+22230000004', 'عرفات',     1),
('د. سيدي (تجريبي)',  'طب الأسنان',    'OM-TEST-105', 'عيادة الابتسامة (تجريبية)','+22230000005','الميناء',  0);
