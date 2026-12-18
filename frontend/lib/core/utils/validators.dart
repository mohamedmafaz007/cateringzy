import 'package:flutter/widgets.dart';
import '../l10n/app_l10n.dart';

class AppValidators {
  AppValidators._();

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

  static String? mobileNumber(String? value) {
    if (value == null || value.trim().isEmpty) {
      return 'Mobile number is required';
    }
    final cleaned = value.trim().replaceAll(RegExp(r'[\s\-()]'), '');
    if (!RegExp(r'^\+?[0-9]{8,15}$').hasMatch(cleaned)) {
      return 'Enter a valid 8-15 digit mobile number';
    }
    return null;
  }

  static String? mobileTr(BuildContext context, String? value) {
    if (value == null || value.trim().isEmpty) {
      return context.tr('Mobile number is required', 'மொபைல் எண் அவசியம்');
    }
    final cleaned = value.trim().replaceAll(RegExp(r'[\s\-()]'), '');
    if (!RegExp(r'^\+?[0-9]{8,15}$').hasMatch(cleaned)) {
      return context.tr(
        'Enter a valid 8-15 digit mobile number',
        'சரியான 8-15 இலக்க மொபைல் எண்ணை உள்ளிடவும்',
      );
    }
    return null;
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
