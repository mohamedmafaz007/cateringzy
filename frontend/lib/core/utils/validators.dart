import 'package:flutter/widgets.dart';
import 'package:phone_numbers_parser/phone_numbers_parser.dart';
import '../l10n/app_l10n.dart';

class AppValidators {
  AppValidators._();

  /// Parses a phone input into normalized E.164 (e.g. `+919876543210`) using
  /// `phone_numbers_parser` (libphonenumber). Never guesses a country code when
  /// neither a `+` prefix nor an explicit [isoCountryCode] is provided.
  static String? parsePhoneToE164(String? raw, {String? isoCountryCode}) {
    if (raw == null) return null;
    final cleaned = raw.trim().replaceAll(RegExp(r'[\s\-()]'), '');
    if (cleaned.isEmpty) return null;

    final normalized =
        cleaned.startsWith('00') ? '+${cleaned.substring(2)}' : cleaned;

    try {
      PhoneNumber parsed;
      if (normalized.startsWith('+')) {
        parsed = PhoneNumber.parse(normalized);
      } else {
        if (isoCountryCode == null || isoCountryCode.trim().isEmpty) {
          return null;
        }
        final iso = IsoCode.values.firstWhere(
          (c) => c.name.toUpperCase() == isoCountryCode.trim().toUpperCase(),
          orElse: () => throw const FormatException('Unknown ISO country'),
        );
        parsed = PhoneNumber.parse(normalized, callerCountry: iso);
      }
      if (!parsed.isValid()) return null;
      return parsed.international;
    } catch (_) {
      return null;
    }
  }

  static String? requiredField(String? value, [String label = 'This field']) {
    if (value == null || value.trim().isEmpty) {
      return '$label is required';
    }
    return null;
  }

  static String? requiredTr(
    BuildContext context,
    String? value,
    String enLabel,
    String taLabel,
  ) {
    if (value == null || value.trim().isEmpty) {
      return context.isTamil
          ? '$taLabel அவசியம்'
          : '$enLabel is required';
    }
    return null;
  }

  static String? mobileNumber(String? value, {String? isoCountryCode}) {
    if (value == null || value.trim().isEmpty) {
      return 'Mobile number is required';
    }
    if (parsePhoneToE164(value, isoCountryCode: isoCountryCode) != null) {
      return null;
    }
    final cleaned = value.trim().replaceAll(RegExp(r'[\s\-()]'), '');
    if (isoCountryCode == null && !RegExp(r'^\+?[0-9]{8,15}$').hasMatch(cleaned)) {
      return 'Enter a valid mobile number with country code';
    }
    return isoCountryCode != null
        ? 'Enter a valid phone number for the selected country'
        : 'Enter a valid 8-15 digit mobile number';
  }

  static String? mobileTr(
    BuildContext context,
    String? value, {
    String? isoCountryCode,
  }) {
    if (value == null || value.trim().isEmpty) {
      return context.tr('Mobile number is required', 'மொபைல் எண் அவசியம்');
    }
    if (parsePhoneToE164(value, isoCountryCode: isoCountryCode) != null) {
      return null;
    }
    final cleaned = value.trim().replaceAll(RegExp(r'[\s\-()]'), '');
    if (isoCountryCode == null && RegExp(r'^\+?[0-9]{8,15}$').hasMatch(cleaned)) {
      return null;
    }
    return context.tr(
      'Enter a valid mobile number with country code',
      'நாட்டுக் குறியீட்டுடன் சரியான மொபைல் எண்ணை உள்ளிடவும்',
    );
  }

  static String? optionalEmail(String? value) {
    if (value == null || value.trim().isEmpty) return null;
    if (!RegExp(r'^[^@\s]+@[^@\s]+\.[^@\s]+$').hasMatch(value.trim())) {
      return 'Enter a valid email address';
    }
    return null;
  }

  static String? emailTr(BuildContext context, String? value) {
    if (value == null || value.trim().isEmpty) return null;
    if (!RegExp(r'^[^@\s]+@[^@\s]+\.[^@\s]+$').hasMatch(value.trim())) {
      return context.tr(
        'Enter a valid email address',
        'சரியான மின்னஞ்சல் முகவரியை உள்ளிடவும்',
      );
    }
    return null;
  }

  static String? password(String? value) {
    if (value == null || value.isEmpty) {
      return 'Password is required';
    }
    if (value.length < 8) {
      return 'Password must be at least 8 characters';
    }
    return null;
  }

  static String? passwordTr(BuildContext context, String? value) {
    if (value == null || value.isEmpty) {
      return context.tr('Password is required', 'கடவுச்சொல் அவசியம்');
    }
    if (value.length < 8) {
      return context.tr(
        'Password must be at least 8 characters',
        'கடவுச்சொல் குறைந்தது 8 எழுத்துகள் இருக்க வேண்டும்',
      );
    }
    return null;
  }

  static String? positiveNumber(String? value, [String label = 'Value']) {
    if (value == null || value.trim().isEmpty) return '$label is required';
    final parsed = num.tryParse(value.trim());
    if (parsed == null || parsed <= 0) {
      return '$label must be greater than 0';
    }
    return null;
  }

  static String? positiveTr(
    BuildContext context,
    String? value,
    String enLabel,
    String taLabel,
  ) {
    if (value == null || value.trim().isEmpty) {
      return context.isTamil
          ? '$taLabel அவசியம்'
          : '$enLabel is required';
    }
    final parsed = num.tryParse(value.trim());
    if (parsed == null || parsed <= 0) {
      return context.isTamil
          ? '$taLabel 0-ஐ விட அதிகமாக இருக்க வேண்டும்'
          : '$enLabel must be greater than 0';
    }
    return null;
  }
}
