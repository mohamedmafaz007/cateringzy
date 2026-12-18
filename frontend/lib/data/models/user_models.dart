import '../../core/utils/json_parser.dart';

class CategoryItem {
  final String id;
  final String name;
  final String slug;
  final String? description;

  const CategoryItem({
    required this.id,
    required this.name,
    required this.slug,
    this.description,
  });

  factory CategoryItem.fromJson(Map<String, dynamic> json) => CategoryItem(
        id: json['id']?.toString() ?? '',
        name: json['name']?.toString() ?? '',
        slug: json['slug']?.toString() ?? '',
        description: json['description']?.toString(),
      );
}

class OwnerProfileModel {
  final String id;
  final String userId;
  final String fullName;
  final String businessName;
  final String businessAddress;
  final String? city;
  final String? state;
  final String? postalCode;
  final String? businessDescription;
  final String? profileImageUrl;
  final int profileCompletionPercent;

  const OwnerProfileModel({
    required this.id,
    required this.userId,
    required this.fullName,
    required this.businessName,
    required this.businessAddress,
    this.city,
    this.state,
    this.postalCode,
    this.businessDescription,
    this.profileImageUrl,
    this.profileCompletionPercent = 0,
  });

  factory OwnerProfileModel.fromJson(Map<String, dynamic> json) => OwnerProfileModel(
        id: json['id']?.toString() ?? '',
        userId: json['userId']?.toString() ?? '',
        fullName: json['fullName']?.toString() ?? '',
        businessName: json['businessName']?.toString() ?? '',
        businessAddress: json['businessAddress']?.toString() ?? '',
        city: json['city']?.toString(),
        state: json['state']?.toString(),
        postalCode: json['postalCode']?.toString(),
        businessDescription: json['businessDescription']?.toString(),
        profileImageUrl: json['profileImageUrl']?.toString(),
        profileCompletionPercent: JsonParser.toInt(json['profileCompletionPercent']),
      );
}

class WorkerProfileModel {
  final String id;
  final String userId;
  final String fullName;
  final String? profileImageUrl;
  final DateTime? dateOfBirth;
  final int? age;
  final String? gender;
  final String currentLocation;
  final String? city;
  final String? state;
  final double? latitude;
  final double? longitude;
  final String address;
  final int experienceYears;
  final String? previousExperience;
  final List<String> languagesKnown;
  final String? emergencyContactName;
  final String? emergencyContactPhone;
  final int profileCompletionPercent;
  final List<CategoryItem> categories;
  final int workHistoryCount;

  const WorkerProfileModel({
    required this.id,
    required this.userId,
    required this.fullName,
    this.profileImageUrl,
    this.dateOfBirth,
    this.age,
    this.gender,
    required this.currentLocation,
    this.city,
    this.state,
    this.latitude,
    this.longitude,
    required this.address,
    this.experienceYears = 0,
    this.previousExperience,
    this.languagesKnown = const [],
    this.emergencyContactName,
    this.emergencyContactPhone,
    this.profileCompletionPercent = 0,
    this.categories = const [],
    this.workHistoryCount = 0,
  });

  factory WorkerProfileModel.fromJson(Map<String, dynamic> json) => WorkerProfileModel(
        id: json['id']?.toString() ?? '',
        userId: json['userId']?.toString() ?? '',
        fullName: json['fullName']?.toString() ?? '',
        profileImageUrl: json['profileImageUrl']?.toString(),
        dateOfBirth: json['dateOfBirth'] != null
            ? DateTime.tryParse(json['dateOfBirth'].toString())
            : null,
        age: JsonParser.toIntOrNull(json['age']),
        gender: json['gender']?.toString(),
        currentLocation: json['currentLocation']?.toString() ?? '',
        city: json['city']?.toString(),
        state: json['state']?.toString(),
        latitude: JsonParser.toDoubleOrNull(json['latitude']),
        longitude: JsonParser.toDoubleOrNull(json['longitude']),
        address: json['address']?.toString() ?? '',
        experienceYears: JsonParser.toInt(json['experienceYears']),
        previousExperience: json['previousExperience']?.toString(),
        languagesKnown: (json['languagesKnown'] as List<dynamic>?)
                ?.map((e) => e.toString())
                .toList() ??
            const [],
        emergencyContactName: json['emergencyContactName']?.toString(),
        emergencyContactPhone: json['emergencyContactPhone']?.toString(),
        profileCompletionPercent: JsonParser.toInt(json['profileCompletionPercent']),
        categories: (json['categories'] as List<dynamic>?)
                ?.map((e) => CategoryItem.fromJson(e as Map<String, dynamic>))
                .toList() ??
            const [],
        workHistoryCount: JsonParser.toInt(json['workHistoryCount']),
      );
}

class UserModel {
  final String id;
  final String role; // OWNER | WORKER | ADMIN
  final String mobileNumber;
  final String? email;
  final bool isMobileVerified;
  final String status;
  final OwnerProfileModel? ownerProfile;
  final WorkerProfileModel? workerProfile;

  const UserModel({
    required this.id,
    required this.role,
    required this.mobileNumber,
    this.email,
    required this.isMobileVerified,
    required this.status,
    this.ownerProfile,
    this.workerProfile,
  });

  bool get isOwner => role == 'OWNER';
  bool get isWorker => role == 'WORKER';

  factory UserModel.fromJson(Map<String, dynamic> json) => UserModel(
        id: json['id']?.toString() ?? '',
        role: json['role']?.toString() ?? '',
        mobileNumber: json['mobileNumber']?.toString() ?? '',
        email: json['email']?.toString(),
        isMobileVerified: json['isMobileVerified'] == true,
        status: json['status']?.toString() ?? 'ACTIVE',
        ownerProfile: json['ownerProfile'] is Map<String, dynamic>
            ? OwnerProfileModel.fromJson(json['ownerProfile'] as Map<String, dynamic>)
            : null,
        workerProfile: json['workerProfile'] is Map<String, dynamic>
            ? WorkerProfileModel.fromJson(json['workerProfile'] as Map<String, dynamic>)
            : null,
      );
}

class SessionItemModel {
  final String id;
  final String? deviceInfo;
  final String? ipAddress;
  final DateTime createdAt;
  final DateTime expiresAt;
  final bool isCurrent;

  const SessionItemModel({
    required this.id,
    this.deviceInfo,
    this.ipAddress,
    required this.createdAt,
    required this.expiresAt,
    required this.isCurrent,
  });

  factory SessionItemModel.fromJson(Map<String, dynamic> json) => SessionItemModel(
        id: json['id']?.toString() ?? '',
        deviceInfo: json['deviceInfo']?.toString(),
        ipAddress: json['ipAddress']?.toString(),
        createdAt: DateTime.parse(json['createdAt'].toString()),
        expiresAt: DateTime.parse(json['expiresAt'].toString()),
        isCurrent: json['isCurrent'] == true,
      );
}

