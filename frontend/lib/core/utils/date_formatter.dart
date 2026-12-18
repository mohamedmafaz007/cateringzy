import 'package:intl/intl.dart';

class DateFormatter {
  DateFormatter._();

  static String formatDate(DateTime date) {
    return DateFormat('dd MMM yyyy').format(date.toLocal());
  }

  static String formatDateTime(DateTime dateTime) {
    return DateFormat('dd MMM yyyy, hh:mm a').format(dateTime.toLocal());
  }

  static String formatCurrency(num amount) {
    final format = NumberFormat.currency(locale: 'en_IN', symbol: '₹', decimalDigits: 0);
    return format.format(amount);
  }

  static String salaryBasisLabel(String basis) {
    switch (basis.toUpperCase()) {
      case 'PER_HOUR':
        return '/ hour';
      case 'PER_SHIFT':
        return '/ shift';
      case 'PER_DAY':
        return '/ day';
      default:
        return '';
    }
  }

  static String formatTime12h(String hhmm) {
    try {
      final parts = hhmm.split(':').map((e) => int.parse(e.trim())).toList();
      if (parts.length < 2) return hhmm;
      return formatHourMinute12h(parts[0], parts[1]);
    } catch (_) {
      return hhmm;
    }
  }

  static String formatHourMinute12h(int hour, int minute) {
    final period = hour >= 12 ? 'PM' : 'AM';
    final h12 = hour % 12 == 0 ? 12 : hour % 12;
    return '${h12.toString().padLeft(2, '0')}:${minute.toString().padLeft(2, '0')} $period';
  }

  static String formatTimeRange12h(String startHhmm, String endHhmm) {
    return '${formatTime12h(startHhmm)} - ${formatTime12h(endHhmm)}';
  }

  static String computeDurationLabel(String startTime, String endTime) {
    try {
      final sParts = startTime.split(':').map(int.parse).toList();
      final eParts = endTime.split(':').map(int.parse).toList();
      var startMins = sParts[0] * 60 + sParts[1];
      var endMins = eParts[0] * 60 + eParts[1];
      if (endMins < startMins) endMins += 24 * 60;
      final diff = endMins - startMins;
      final hrs = diff ~/ 60;
      final mins = diff % 60;
      if (mins == 0) return '${hrs}h';
      return '${hrs}h ${mins}m';
    } catch (_) {
      return '$startTime - $endTime';
    }
  }
}

