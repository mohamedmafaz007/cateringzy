import 'package:cateringzy/core/utils/date_formatter.dart';
import 'package:cateringzy/core/utils/validators.dart';
import 'package:cateringzy/data/models/event_models.dart';
import 'package:cateringzy/data/models/user_models.dart';
import 'package:flutter_test/flutter_test.dart';

void main() {
  group('AppValidators', () {
    test('validates mobile numbers properly', () {
      expect(AppValidators.mobileNumber(''), isNotNull);
      expect(AppValidators.mobileNumber('123'), isNotNull);
      expect(AppValidators.mobileNumber('+919876543210'), isNull);
    });

    test('parses and normalizes E.164 phone numbers with libphonenumber', () {
      expect(AppValidators.parsePhoneToE164('+91 98765-43210'), '+919876543210');
      expect(
        AppValidators.parsePhoneToE164('9876543210', isoCountryCode: 'IN'),
        '+919876543210',
      );
      // Never guesses a country code without + prefix or explicit country selector
      expect(AppValidators.parsePhoneToE164('9876543210'), isNull);
      expect(AppValidators.parsePhoneToE164('12345', isoCountryCode: 'IN'), isNull);
    });

    test('validates optional email', () {
      expect(AppValidators.optionalEmail(''), isNull);
      expect(AppValidators.optionalEmail('not-an-email'), isNotNull);
      expect(AppValidators.optionalEmail('chef@cateringzy.com'), isNull);
    });

    test('validates password minimum length', () {
      expect(AppValidators.password('1234567'), isNotNull);
      expect(AppValidators.password('StrongPass1!'), isNull);
    });
  });

  group('DateFormatter & Models', () {
    test('computes shift duration across midnight', () {
      expect(DateFormatter.computeDurationLabel('18:00', '23:30'), '5h 30m');
      expect(DateFormatter.computeDurationLabel('20:00', '02:00'), '6h');
    });

    test('parses EventModel with remaining vacancies and protected owner contact', () {
      final event = EventModel.fromJson({
        'id': 'ev-1',
        'title': 'Grand Wedding Reception',
        'description': 'Buffet service for 600 guests',
        'eventDate': '2026-12-28',
        'startTime': '17:00',
        'endTime': '23:00',
        'venueName': 'Palace Grounds',
        'address': 'Jayamahal Rd',
        'city': 'Bengaluru',
        'state': 'Karnataka',
        'postalCode': '560006',
        'workersRequired': 20,
        'confirmedWorkersCount': 15,
        'salaryAmount': 1200,
        'salaryBasis': 'PER_SHIFT',
        'applicationClosingDate': '2026-12-26T23:59:00.000Z',
        'status': 'PUBLISHED',
        'owner': {
          'businessName': 'Royal Caterers',
          'mobileNumber': null,
          'contactHiddenReason': 'Contact details are unlocked once your application is accepted',
        },
      });

      expect(event.remainingVacancies, 5);
      expect(event.ownerMobileNumber, isNull);
      expect(event.ownerBusinessName, 'Royal Caterers');
    });

    test('parses UserModel for OWNER and WORKER roles', () {
      final ownerUser = UserModel.fromJson({
        'id': 'u-1',
        'role': 'OWNER',
        'mobileNumber': '+919876543210',
        'isMobileVerified': true,
        'status': 'ACTIVE',
      });
      expect(ownerUser.isOwner, isTrue);
      expect(ownerUser.isWorker, isFalse);
    });
  });
}

