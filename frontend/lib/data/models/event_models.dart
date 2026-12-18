import '../../core/utils/json_parser.dart';

class EventRoleRequirement {
  final String id;
  final String categoryName;
  final String categorySlug;
  final int workersNeeded;
  final int confirmedCount;
  final int remainingVacancies;
  final double salaryAmount;

  const EventRoleRequirement({
    this.id = '',
    required this.categoryName,
    required this.categorySlug,
    required this.workersNeeded,
    this.confirmedCount = 0,
    this.remainingVacancies = 0,
    required this.salaryAmount,
  });

  factory EventRoleRequirement.fromJson(Map<String, dynamic> json) {
    final needed = JsonParser.toInt(json['workersNeeded'], fallback: 1);
    final confirmed = JsonParser.toInt(json['confirmedCount']);
    return EventRoleRequirement(
      id: json['id']?.toString() ?? '',
      categoryName: json['categoryName']?.toString() ?? '',
      categorySlug: json['categorySlug']?.toString() ?? '',
      workersNeeded: needed,
      confirmedCount: confirmed,
      remainingVacancies:
          JsonParser.toIntOrNull(json['remainingVacancies']) ??
              (needed - confirmed).clamp(0, needed),
      salaryAmount: JsonParser.toDouble(json['salaryAmount']),
    );
  }
}

class EventModel {
  final String id;
  final String title;
  final String description;
  final DateTime eventDate;
  final String startTime;
  final String endTime;
  final String venueName;
  final String address;
  final String city;
  final String state;
  final String postalCode;
  final double? latitude;
  final double? longitude;
  final int workersRequired;
  final int confirmedWorkersCount;
  final int remainingVacancies;
  final List<String> workerCategoriesNeeded;
  final List<EventRoleRequirement> roleRequirements;
  final int minExperienceYears;
  final double salaryAmount;
  final String salaryBasis;
  final bool foodAvailable;
  final bool uniformAvailable;
  final bool accommodationAvailable;
  final String? additionalInstructions;
  final DateTime applicationClosingDate;
  final String status;
  final String? cancellationReason;
  final String? eventCategoryId;
  final String? eventCategoryName;
  final String? ownerBusinessName;
  final String? ownerFullName;
  final String? ownerMobileNumber;
  final String? ownerProfileImageUrl;
  final String? contactHiddenReason;
  final double? distanceKm;
  final String? myApplicationStatus;
  final String? myApplicationId;
  final String? myAppliedRoleSlug;
  final String? myAppliedRoleName;
  final double? myAppliedSalary;
  final String? myApplicationRejectionReason;
  final int totalApplications;
  final int pendingApplications;

  const EventModel({
    required this.id,
    required this.title,
    required this.description,
    required this.eventDate,
    required this.startTime,
    required this.endTime,
    required this.venueName,
    required this.address,
    required this.city,
    required this.state,
    required this.postalCode,
    this.latitude,
    this.longitude,
    required this.workersRequired,
    required this.confirmedWorkersCount,
    required this.remainingVacancies,
    this.workerCategoriesNeeded = const [],
    this.roleRequirements = const [],
    this.minExperienceYears = 0,
    required this.salaryAmount,
    required this.salaryBasis,
    this.foodAvailable = false,
    this.uniformAvailable = false,
    this.accommodationAvailable = false,
    this.additionalInstructions,
    required this.applicationClosingDate,
    required this.status,
    this.cancellationReason,
    this.eventCategoryId,
    this.eventCategoryName,
    this.ownerBusinessName,
    this.ownerFullName,
    this.ownerMobileNumber,
    this.ownerProfileImageUrl,
    this.contactHiddenReason,
    this.distanceKm,
    this.myApplicationStatus,
    this.myApplicationId,
    this.myAppliedRoleSlug,
    this.myAppliedRoleName,
    this.myAppliedSalary,
    this.myApplicationRejectionReason,
    this.totalApplications = 0,
    this.pendingApplications = 0,
  });

  String salarySummary(String basisLabel) {
    if (roleRequirements.isNotEmpty) {
      final amounts = roleRequirements.map((r) => r.salaryAmount).toList()..sort();
      final minVal = amounts.first.toStringAsFixed(0);
      final maxVal = amounts.last.toStringAsFixed(0);
      if (minVal != maxVal) {
        return '₹$minVal – ₹$maxVal / $basisLabel';
      }
      return '₹$minVal / $basisLabel';
    }
    return '₹${salaryAmount.toStringAsFixed(0)} / $basisLabel';
  }

  factory EventModel.fromJson(Map<String, dynamic> json) {
    final cat = json['eventCategory'];
    final owner = json['owner'];
    final myApp = json['myApplication'];
    final req = JsonParser.toInt(json['workersRequired']);
    final conf = JsonParser.toInt(json['confirmedWorkersCount']);

    return EventModel(
      id: json['id']?.toString() ?? '',
      title: json['title']?.toString() ?? '',
      description: json['description']?.toString() ?? '',
      eventDate: DateTime.tryParse(json['eventDate']?.toString() ?? '') ?? DateTime.now(),
      startTime: json['startTime']?.toString() ?? '',
      endTime: json['endTime']?.toString() ?? '',
      venueName: json['venueName']?.toString() ?? '',
      address: json['address']?.toString() ?? '',
      city: json['city']?.toString() ?? '',
      state: json['state']?.toString() ?? '',
      postalCode: json['postalCode']?.toString() ?? '',
      latitude: JsonParser.toDoubleOrNull(json['latitude']),
      longitude: JsonParser.toDoubleOrNull(json['longitude']),
      workersRequired: req,
      confirmedWorkersCount: conf,
      remainingVacancies:
          JsonParser.toIntOrNull(json['remainingVacancies']) ?? (req - conf).clamp(0, req),
      workerCategoriesNeeded: (json['workerCategoriesNeeded'] as List<dynamic>?)
              ?.map((e) => e.toString())
              .toList() ??
          const [],
      roleRequirements: (json['roleRequirements'] as List<dynamic>?)
              ?.whereType<Map<String, dynamic>>()
              .map(EventRoleRequirement.fromJson)
              .toList() ??
          const [],
      minExperienceYears: JsonParser.toInt(json['minExperienceYears']),
      salaryAmount: JsonParser.toDouble(json['salaryAmount']),
      salaryBasis: json['salaryBasis']?.toString() ?? 'PER_SHIFT',
      foodAvailable: json['foodAvailable'] == true,
      uniformAvailable: json['uniformAvailable'] == true,
      accommodationAvailable: json['accommodationAvailable'] == true,
      additionalInstructions: json['additionalInstructions']?.toString(),
      applicationClosingDate:
          DateTime.tryParse(json['applicationClosingDate']?.toString() ?? '') ?? DateTime.now(),
      status: json['status']?.toString() ?? 'PUBLISHED',
      cancellationReason: json['cancellationReason']?.toString(),
      eventCategoryId: json['eventCategoryId']?.toString() ??
          (cat is Map<String, dynamic> ? cat['id']?.toString() : null),
      eventCategoryName: cat is Map<String, dynamic>
          ? cat['name']?.toString()
          : (cat is String ? cat : null),
      ownerBusinessName: owner is Map<String, dynamic>
          ? owner['businessName']?.toString()
          : json['businessName']?.toString(),
      ownerFullName: owner is Map<String, dynamic> ? owner['fullName']?.toString() : null,
      ownerMobileNumber:
          owner is Map<String, dynamic> ? owner['mobileNumber']?.toString() : null,
      ownerProfileImageUrl:
          owner is Map<String, dynamic> ? owner['profileImageUrl']?.toString() : null,
      contactHiddenReason:
          owner is Map<String, dynamic> ? owner['contactHiddenReason']?.toString() : null,
      distanceKm: JsonParser.toDoubleOrNull(json['distanceKm']),
      myApplicationStatus: myApp is Map<String, dynamic>
          ? myApp['status']?.toString()
          : json['myApplicationStatus']?.toString(),
      myApplicationId: myApp is Map<String, dynamic> ? myApp['id']?.toString() : null,
      myAppliedRoleSlug:
          myApp is Map<String, dynamic> ? myApp['appliedRoleSlug']?.toString() : null,
      myAppliedRoleName:
          myApp is Map<String, dynamic> ? myApp['appliedRoleName']?.toString() : null,
      myAppliedSalary: myApp is Map<String, dynamic>
          ? JsonParser.toDoubleOrNull(myApp['appliedSalary'])
          : null,
      myApplicationRejectionReason: myApp is Map<String, dynamic>
          ? myApp['rejectionReason']?.toString()
          : null,
      totalApplications: JsonParser.toInt(json['totalApplications']),
      pendingApplications: JsonParser.toInt(json['pendingApplications']),
    );
  }
}

class ApplicantSummary {
  final String id;
  final String userId;
  final String fullName;
  final String? profileImageUrl;
  final String? mobileNumber;
  final bool canContactDirectly;
  final int experienceYears;
  final String? previousExperience;
  final String currentLocation;
  final String? city;
  final List<String> languagesKnown;
  final List<String> categories;
  final String? address;
  final int? completedJobsCount;

  const ApplicantSummary({
    required this.id,
    required this.userId,
    required this.fullName,
    this.profileImageUrl,
    this.mobileNumber,
    this.canContactDirectly = false,
    this.experienceYears = 0,
    this.previousExperience,
    required this.currentLocation,
    this.city,
    this.languagesKnown = const [],
    this.categories = const [],
    this.address,
    this.completedJobsCount,
  });

  factory ApplicantSummary.fromJson(Map<String, dynamic> json) => ApplicantSummary(
        id: json['id']?.toString() ?? '',
        userId: json['userId']?.toString() ?? '',
        fullName: json['fullName']?.toString() ?? '',
        profileImageUrl: json['profileImageUrl']?.toString(),
        mobileNumber: json['mobileNumber']?.toString(),
        canContactDirectly: json['canContactDirectly'] == true,
        experienceYears: JsonParser.toInt(json['experienceYears']),
        previousExperience: json['previousExperience']?.toString(),
        currentLocation: json['currentLocation']?.toString() ?? '',
        city: json['city']?.toString(),
        languagesKnown: (json['languagesKnown'] as List<dynamic>?)
                ?.map((e) => e.toString())
                .toList() ??
            const [],
        categories: (json['categories'] as List<dynamic>?)
                ?.map((e) => e is Map<String, dynamic> ? (e['name']?.toString() ?? '') : e.toString())
                .where((s) => s.isNotEmpty)
                .toList() ??
            const [],
        address: json['address']?.toString(),
        completedJobsCount: JsonParser.toIntOrNull(json['completedJobsCount']),
      );
}

class EventApplicationModel {
  final String id;
  final String eventId;
  final String status;
  final String? appliedRoleSlug;
  final String? appliedRoleName;
  final double? appliedSalary;
  final String? coverNote;
  final String? rejectionReason;
  final String? withdrawalReason;
  final DateTime appliedAt;
  final DateTime? reviewedAt;
  final String? attendanceStatus;
  final ApplicantSummary? worker;
  final EventModel? event;

  const EventApplicationModel({
    required this.id,
    required this.eventId,
    required this.status,
    this.appliedRoleSlug,
    this.appliedRoleName,
    this.appliedSalary,
    this.coverNote,
    this.rejectionReason,
    this.withdrawalReason,
    required this.appliedAt,
    this.reviewedAt,
    this.attendanceStatus,
    this.worker,
    this.event,
  });

  factory EventApplicationModel.fromJson(Map<String, dynamic> json) => EventApplicationModel(
        id: json['id']?.toString() ?? '',
        eventId: json['eventId']?.toString() ??
            (json['event'] is Map<String, dynamic> ? json['event']['id']?.toString() ?? '' : ''),
        status: json['status']?.toString() ?? 'PENDING',
        appliedRoleSlug: json['appliedRoleSlug']?.toString(),
        appliedRoleName: json['appliedRoleName']?.toString(),
        appliedSalary: JsonParser.toDoubleOrNull(json['appliedSalary']),
        coverNote: json['coverNote']?.toString(),
        rejectionReason: json['rejectionReason']?.toString(),
        withdrawalReason: json['withdrawalReason']?.toString(),
        appliedAt: DateTime.tryParse(json['appliedAt']?.toString() ?? '') ?? DateTime.now(),
        reviewedAt: json['reviewedAt'] != null
            ? DateTime.tryParse(json['reviewedAt'].toString())
            : null,
        attendanceStatus: json['attendanceStatus']?.toString(),
        worker: json['worker'] is Map<String, dynamic>
            ? ApplicantSummary.fromJson(json['worker'] as Map<String, dynamic>)
            : null,
        event: json['event'] is Map<String, dynamic>
            ? EventModel.fromJson(json['event'] as Map<String, dynamic>)
            : null,
      );
}

class AttendanceWorkerModel {
  final String attendanceId;
  final String applicationId;
  final String workerProfileId;
  final String fullName;
  final String? profileImageUrl;
  final String mobileNumber;
  final List<String> categories;
  final String status;
  final String? notes;

  const AttendanceWorkerModel({
    required this.attendanceId,
    required this.applicationId,
    required this.workerProfileId,
    required this.fullName,
    this.profileImageUrl,
    required this.mobileNumber,
    this.categories = const [],
    required this.status,
    this.notes,
  });

  factory AttendanceWorkerModel.fromJson(Map<String, dynamic> json) => AttendanceWorkerModel(
        attendanceId: json['attendanceId']?.toString() ?? '',
        applicationId: json['applicationId']?.toString() ?? '',
        workerProfileId: json['workerProfileId']?.toString() ?? '',
        fullName: json['fullName']?.toString() ?? '',
        profileImageUrl: json['profileImageUrl']?.toString(),
        mobileNumber: json['mobileNumber']?.toString() ?? '',
        categories: (json['categories'] as List<dynamic>?)
                ?.map((e) => e.toString())
                .toList() ??
            const [],
        status: json['status']?.toString() ?? 'UNMARKED',
        notes: json['notes']?.toString(),
      );
}

class NotificationItemModel {
  final String id;
  final String type;
  final String title;
  final String body;
  final Map<String, dynamic>? data;
  final bool isRead;
  final DateTime createdAt;

  const NotificationItemModel({
    required this.id,
    required this.type,
    required this.title,
    required this.body,
    this.data,
    required this.isRead,
    required this.createdAt,
  });

  factory NotificationItemModel.fromJson(Map<String, dynamic> json) => NotificationItemModel(
        id: json['id']?.toString() ?? '',
        type: json['type']?.toString() ?? 'SYSTEM',
        title: json['title']?.toString() ?? '',
        body: json['body']?.toString() ?? '',
        data: json['data'] is Map<String, dynamic>
            ? json['data'] as Map<String, dynamic>
            : null,
        isRead: json['isRead'] == true,
        createdAt: DateTime.tryParse(json['createdAt']?.toString() ?? '') ?? DateTime.now(),
      );
}

