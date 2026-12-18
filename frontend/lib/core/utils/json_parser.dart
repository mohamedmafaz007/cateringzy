/// Safe JSON numeric parsers that handle both JSON numbers and numeric strings
/// (for example Prisma `Decimal` serialized as `"500"` or `"12.50"`).
class JsonParser {
  JsonParser._();

  static int toInt(dynamic value, {int fallback = 0}) {
    return toIntOrNull(value) ?? fallback;
  }

  static int? toIntOrNull(dynamic value) {
    if (value == null) return null;
    if (value is int) return value;
    if (value is num) return value.toInt();
    if (value is String) {
      final trimmed = value.trim();
      if (trimmed.isEmpty) return null;
      return int.tryParse(trimmed) ?? double.tryParse(trimmed)?.toInt();
    }
    return null;
  }

  static double toDouble(dynamic value, {double fallback = 0}) {
    return toDoubleOrNull(value) ?? fallback;
  }

  static double? toDoubleOrNull(dynamic value) {
    if (value == null) return null;
    if (value is double) return value;
    if (value is num) return value.toDouble();
    if (value is String) {
      final trimmed = value.trim();
      if (trimmed.isEmpty) return null;
      return double.tryParse(trimmed);
    }
    return null;
  }
}

