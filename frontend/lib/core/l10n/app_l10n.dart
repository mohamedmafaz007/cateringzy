import 'package:flutter/material.dart';

class AppL10n {
  final Locale locale;

  const AppL10n(this.locale);

  static const LocalizationsDelegate<AppL10n> delegate = _AppL10nDelegate();

  static const List<Locale> supportedLocales = [
    Locale('en'),
    Locale('ta'),
  ];

  bool get isTamil => locale.languageCode == 'ta';

  static AppL10n of(BuildContext context) {
    return Localizations.of<AppL10n>(context, AppL10n) ??
        const AppL10n(Locale('en'));
  }

  String tr(String en, String ta) => isTamil ? ta : en;

  String status(String rawStatus) {
    final normalized = rawStatus.toUpperCase();
    if (!isTamil) return normalized.replaceAll('_', ' ');
    return switch (normalized) {
      'DRAFT' => 'வரைவு',
      'PUBLISHED' => 'வெளியிடப்பட்டது',
      'PAUSED' => 'நிறுத்தப்பட்டது',
      'ONGOING' => 'நடைபெறுகிறது',
      'COMPLETED' => 'முடிந்தது',
      'CANCELLED' => 'ரத்து செய்யப்பட்டது',
      'PENDING' => 'நிலுவையில்',
      'ACCEPTED' => 'ஏற்கப்பட்டது',
      'REJECTED' => 'நிராகரிக்கப்பட்டது',
      'WITHDRAWN' => 'திரும்பப் பெறப்பட்டது',
      'PRESENT' => 'வந்தவர்',
      'ABSENT' => 'வராதவர்',
      'UNMARKED' => 'குறிக்கப்படவில்லை',
      'ACTIVE' => 'செயலில்',
      'SUSPENDED' => 'இடைநீக்கம்',
      'UPCOMING' => 'வரவிருக்கும்',
      'ALL' => 'அனைத்தும்',
      _ => normalized.replaceAll('_', ' '),
    };
  }

  String salaryBasis(String basis) {
    if (!isTamil) {
      return switch (basis.toUpperCase()) {
        'PER_HOUR' => '/ hour',
        'PER_SHIFT' => '/ shift',
        'PER_DAY' => '/ day',
        _ => '',
      };
    }
    return switch (basis.toUpperCase()) {
      'PER_HOUR' => '/ மணிநேரம்',
      'PER_SHIFT' => '/ ஷிப்ட்',
      'PER_DAY' => '/ நாள்',
      _ => '',
    };
  }

  String category(String name) {
    if (!isTamil) return name;
    const map = {
      'Wedding & Marriage': 'திருமண நிகழ்வு',
      'Marriage': 'திருமணம்',
      'Reception & Gala': 'வரவேற்பு விழா',
      'Reception': 'வரவேற்பு',
      'Corporate Event': 'நிறுவன நிகழ்வு',
      'Sangeet & Mehendi': 'சங்கீத் & மெஹந்தி',
      'Birthday & Private Party': 'பிறந்தநாள் & தனியார் விழா',
      'Religious & Festival Feast': 'திருவிழா & அன்னதானம்',
      'Buffet Server': 'பஃபே பரிமாறுபவர்',
      'Table Steward / Waiter': 'மேசை சேவகர் / வெயிட்டர்',
      'Table Steward': 'மேசை சேவகர்',
      'Head Captain': 'தலைமை கேப்டன்',
      'Beverage Server': 'பானம் பரிமாறுபவர்',
      'Live Counter Chef': 'லைவ் கவுண்டர் சமையல்காரர்',
      'Kitchen Helper': 'சமையலறை உதவியாளர்',
      'Cleaner & Dishwashing Staff': 'சுத்தம் & பாத்திரம் கழுவுபவர்',
    };
    return map[name] ?? name;
  }

  String languageName(String lang) {
    if (!isTamil) return lang;
    const map = {
      'English': 'ஆங்கிலம்',
      'Tamil': 'தமிழ்',
      'Hindi': 'இந்தி',
      'Kannada': 'கன்னடம்',
      'Telugu': 'தெலுங்கு',
      'Malayalam': 'மலையாளம்',
      'Marathi': 'மராத்தி',
      'Bengali': 'வங்காளம்',
      'Gujarati': 'குஜராத்தி',
      'Punjabi': 'பஞ்சாபி',
    };
    return map[lang] ?? lang;
  }

  String genderLabel(String g) {
    if (!isTamil) return g.replaceAll('_', ' ');
    return switch (g) {
      'MALE' => 'ஆண்',
      'FEMALE' => 'பெண்',
      'OTHER' => 'மற்றவை',
      'PREFER_NOT_TO_SAY' => 'குறிப்பிட விரும்பவில்லை',
      _ => g,
    };
  }

  String sortLabel(String sortKey) {
    if (!isTamil) {
      return switch (sortKey) {
        'latest' => 'Sort: Latest',
        'nearest' => 'Sort: Nearest',
        'salary_high' => 'Salary: High-Low',
        'salary_low' => 'Salary: Low-High',
        'closing_soon' => 'Closing Soon',
        _ => sortKey,
      };
    }
    return switch (sortKey) {
      'latest' => 'வரிசை: புதியவை',
      'nearest' => 'வரிசை: அருகிலுள்ளவை',
      'salary_high' => 'ஊதியம்: அதிகம் → குறைவு',
      'salary_low' => 'ஊதியம்: குறைவு → அதிகம்',
      'closing_soon' => 'விரைவில் முடியும்',
      _ => sortKey,
    };
  }
}

class _AppL10nDelegate extends LocalizationsDelegate<AppL10n> {
  const _AppL10nDelegate();

  @override
  bool isSupported(Locale locale) =>
      locale.languageCode == 'en' || locale.languageCode == 'ta';

  @override
  Future<AppL10n> load(Locale locale) async => AppL10n(locale);

  @override
  bool shouldReload(covariant LocalizationsDelegate<AppL10n> old) => false;
}

extension AppL10nContext on BuildContext {
  AppL10n get l10n => AppL10n.of(this);
  bool get isTamil => l10n.isTamil;
  String tr(String en, String ta) => l10n.tr(en, ta);
}

