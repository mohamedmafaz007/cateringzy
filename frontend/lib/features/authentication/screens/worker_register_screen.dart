import 'dart:io';
import 'package:flutter/foundation.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:image_picker/image_picker.dart';
import '../../../core/constants/app_constants.dart';
import '../../../core/l10n/app_l10n.dart';
import '../../../core/network/dio_client.dart';
import '../../../core/utils/date_formatter.dart';
import '../../../core/utils/location_helper.dart';
import '../../../core/utils/validators.dart';
import '../../../core/widgets/app_text_field.dart';
import '../../../core/widgets/language_switcher.dart';
import '../../../core/widgets/map_location_picker.dart';
import '../../../core/widgets/primary_button.dart';
import '../../../data/models/user_models.dart';
import '../../../data/repositories/auth_repository.dart';
import '../../../data/repositories/shared_repository.dart';
import '../providers/auth_provider.dart';

class WorkerRegisterScreen extends ConsumerStatefulWidget {
  const WorkerRegisterScreen({super.key});

  @override
  ConsumerState<WorkerRegisterScreen> createState() => _WorkerRegisterScreenState();
}

class _WorkerRegisterScreenState extends ConsumerState<WorkerRegisterScreen> {
  final _formKey = GlobalKey<FormState>();
  final _fullNameCtrl = TextEditingController();
  final _mobileCtrl = TextEditingController();
  final _emailCtrl = TextEditingController();
  final _passwordCtrl = TextEditingController();
  final _locationCtrl = TextEditingController();
  final _cityCtrl = TextEditingController();
  final _addressCtrl = TextEditingController();
  final _emergencyNameCtrl = TextEditingController();
  final _emergencyPhoneCtrl = TextEditingController();
  final _otpCtrl = TextEditingController();

  DateTime? _dob;
  String? _gender;
  double? _lat;
  double? _lng;
  bool _obscurePassword = true;
  bool _otpSent = false;
  bool _otpVerified = false;
  bool _sendingOtp = false;
  bool _verifyingOtp = false;
  bool _loadingLocation = false;
  XFile? _pickedImageFile;

  List<CategoryItem> _allCategories = [];
  final Set<String> _selectedCategorySlugs = {};
  final Set<String> _selectedLanguages = {'English'};

  @override
  void initState() {
    super.initState();
    _loadCategories();
  }

  Future<void> _loadCategories() async {
    try {
      final cats = await ref.read(sharedRepositoryProvider).getCategories();
      if (mounted) {
        setState(() => _allCategories = cats.workerCategories);
      }
    } catch (_) {}
  }

  @override
  void dispose() {
    _fullNameCtrl.dispose();
    _mobileCtrl.dispose();
    _emailCtrl.dispose();
    _passwordCtrl.dispose();
    _locationCtrl.dispose();
    _cityCtrl.dispose();
    _addressCtrl.dispose();
    _emergencyNameCtrl.dispose();
    _emergencyPhoneCtrl.dispose();
    _otpCtrl.dispose();
    super.dispose();
  }

  Future<void> _pickPhoto() async {
    final picker = ImagePicker();
    final file =
        await picker.pickImage(source: ImageSource.gallery, maxWidth: 1024, imageQuality: 85);
    if (file != null) setState(() => _pickedImageFile = file);
  }

  void _applyLocationResult(LocationResult loc) {
    final cleanArea = loc.bestLabel;
    setState(() {
      _lat = loc.latitude;
      _lng = loc.longitude;
      if (cleanArea != null && cleanArea.isNotEmpty) {
        _locationCtrl.text = cleanArea;
      }
      if (loc.city != null && loc.city!.isNotEmpty) {
        _cityCtrl.text = loc.city!;
      }
      if (loc.fullAddress != null &&
          loc.fullAddress!.isNotEmpty &&
          _addressCtrl.text.trim().isEmpty) {
        _addressCtrl.text = loc.fullAddress!;
      }
    });
  }

  Future<void> _detectLocation() async {
    setState(() => _loadingLocation = true);
    try {
      final res = await LocationHelper.fetchCurrentLocation(dio: ref.read(dioProvider));
      if (!mounted) return;
      if (res.isSuccess) {
        final loc = res.location!;
        _applyLocationResult(loc);
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(
            content: Text(
              loc.bestLabel != null
                  ? '${context.tr('Location fetched', 'இருப்பிடம் பெறப்பட்டது')}: ${loc.bestLabel}'
                  : context.tr('GPS location captured', 'GPS இருப்பிடம் பெறப்பட்டது'),
            ),
            backgroundColor: AppColors.primaryGreen,
          ),
        );
      } else {
        LocationHelper.showLocationError(
          context,
          res.status,
          onPickOnMap: _pickOnMap,
        );
      }
    } finally {
      if (mounted) setState(() => _loadingLocation = false);
    }
  }

  Future<void> _pickOnMap() async {
    final picked = await showMapLocationPickerSheet(
      context: context,
      dio: ref.read(dioProvider),
      initialLatitude: _lat,
      initialLongitude: _lng,
      title: context.tr('Select Your Location on Map', 'வரைபடத்தில் இடத்தைத் தேர்ந்தெடுக்கவும்'),
    );
    if (!mounted || picked == null) return;
    _applyLocationResult(picked);
  }

  Future<void> _pickDob() async {
    final now = DateTime.now();
    final picked = await showDatePicker(
      context: context,
      initialDate: DateTime(now.year - 22, 1, 1),
      firstDate: DateTime(1950),
      lastDate: DateTime(now.year - 18, now.month, now.day),
    );
    if (picked != null) setState(() => _dob = picked);
  }

  Future<void> _sendOtp() async {
    final mobileErr = AppValidators.mobileTr(context, _mobileCtrl.text);
    if (mobileErr != null) {
      ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(mobileErr)));
      return;
    }
    setState(() => _sendingOtp = true);
    try {
      final res = await ref.read(authRepositoryProvider).sendOtp(
            mobileNumber: _mobileCtrl.text.trim(),
            purpose: 'REGISTER',
          );
      if (!mounted) return;
      setState(() => _otpSent = true);
      final devCode = res['devOtpPreview'];
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(
          content: Text(
            devCode != null
                ? context.tr(
                    'OTP sent! Dev preview code: $devCode',
                    'OTP அனுப்பப்பட்டது! (சோதனை குறியீடு: $devCode)',
                  )
                : context.tr(
                    'OTP sent to ${_mobileCtrl.text.trim()}',
                    '${_mobileCtrl.text.trim()} எண்ணுக்கு OTP அனுப்பப்பட்டது',
                  ),
          ),
          backgroundColor: AppColors.primaryGreen,
        ),
      );
    } catch (e) {
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(content: Text(e.toString()), backgroundColor: AppColors.error),
        );
      }
    } finally {
      if (mounted) setState(() => _sendingOtp = false);
    }
  }

  Future<void> _verifyOtp() async {
    if (_otpCtrl.text.trim().length != 6) {
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(
          content: Text(
            context.tr('Please enter the 6-digit OTP', '6 இலக்க OTP ஐ உள்ளிடவும்'),
          ),
        ),
      );
      return;
    }
    setState(() => _verifyingOtp = true);
    try {
      final ok = await ref.read(authRepositoryProvider).verifyOtp(
            mobileNumber: _mobileCtrl.text.trim(),
            purpose: 'REGISTER',
            otp: _otpCtrl.text.trim(),
          );
      if (mounted && ok) {
        setState(() => _otpVerified = true);
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(
            content: Text(
              context.tr(
                'Mobile verified! You can now create your worker account.',
                'மொபைல் எண் சரிபார்க்கப்பட்டது! இப்போது பணியாளர் கணக்கை உருவாக்கலாம்.',
              ),
            ),
            backgroundColor: AppColors.success,
          ),
        );
      }
    } catch (e) {
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(content: Text(e.toString()), backgroundColor: AppColors.error),
        );
      }
    } finally {
      if (mounted) setState(() => _verifyingOtp = false);
    }
  }

  Future<void> _submit() async {
    if (!(_formKey.currentState?.validate() ?? false)) return;
    FocusScope.of(context).unfocus();

    final payload = <String, dynamic>{
      'fullName': _fullNameCtrl.text.trim(),
      'mobileNumber': _mobileCtrl.text.trim(),
      if (_emailCtrl.text.trim().isNotEmpty) 'email': _emailCtrl.text.trim(),
      'password': _passwordCtrl.text,
      if (_dob != null) 'dateOfBirth': _dob!.toIso8601String().split('T').first,
      if (_gender != null) 'gender': _gender,
      'currentLocation': _locationCtrl.text.trim(),
      if (_cityCtrl.text.trim().isNotEmpty) 'city': _cityCtrl.text.trim(),
      if (_lat != null) 'latitude': _lat,
      if (_lng != null) 'longitude': _lng,
      'address': _addressCtrl.text.trim(),
      'preferredCategories': _selectedCategorySlugs.toList(),
      'languagesKnown': _selectedLanguages.toList(),
      if (_emergencyNameCtrl.text.trim().isNotEmpty)
        'emergencyContactName': _emergencyNameCtrl.text.trim(),
      if (_emergencyPhoneCtrl.text.trim().isNotEmpty)
        'emergencyContactPhone': _emergencyPhoneCtrl.text.trim(),
      if (_otpCtrl.text.trim().length == 6 && !_otpVerified) 'otp': _otpCtrl.text.trim(),
    };

    final ok = await ref.read(authProvider.notifier).registerWorker(payload);
    if (!mounted) return;
    if (ok && _pickedImageFile != null) {
      try {
        final url =
            await ref.read(sharedRepositoryProvider).uploadProfileImage(_pickedImageFile!);
        await ref.read(authRepositoryProvider).dio.patch('/worker/profile', data: {
          'profileImageUrl': url,
        });
        await ref.read(authProvider.notifier).refreshUser();
      } catch (_) {}
    } else if (!ok) {
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(
          content: Text(
            ref.read(authProvider).errorMessage ??
                context.tr('Registration failed', 'பதிவு தோல்வியடைந்தது'),
          ),
          backgroundColor: AppColors.error,
        ),
      );
    }
  }

  @override
  Widget build(BuildContext context) {
    final isBusy = ref.watch(authProvider).isBusy;

    return Scaffold(
      backgroundColor: AppColors.background,
      appBar: AppBar(
        title: Text(context.tr('Catering Worker Registration', 'பணியாளர் பதிவு')),
        actions: const [
          Padding(
            padding: EdgeInsets.only(right: 12),
            child: Center(child: LanguageSwitcherPill()),
          ),
        ],
      ),
      body: SafeArea(
        child: SingleChildScrollView(
          padding: const EdgeInsets.fromLTRB(16, 16, 16, 24),
          child: Form(
            key: _formKey,
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                Container(
                  padding: const EdgeInsets.all(16),
                  decoration: BoxDecoration(
                    color: AppColors.cardMint,
                    borderRadius: BorderRadius.circular(20),
                  ),
                  child: Row(
                    children: [
                      GestureDetector(
                        onTap: _pickPhoto,
                        child: Stack(
                          children: [
                            CircleAvatar(
                              radius: 36,
                              backgroundColor: AppColors.white,
                              backgroundImage: _pickedImageFile != null
                                  ? (kIsWeb
                                      ? NetworkImage(_pickedImageFile!.path)
                                      : FileImage(File(_pickedImageFile!.path))
                                          as ImageProvider)
                                  : null,
                              child: _pickedImageFile == null
                                  ? const Icon(Icons.person_rounded,
                                      size: 34, color: AppColors.primaryGreen)
                                  : null,
                            ),
                            const Positioned(
                              bottom: 0,
                              right: 0,
                              child: CircleAvatar(
                                radius: 13,
                                backgroundColor: AppColors.primaryGreen,
                                child: Icon(Icons.camera_alt_rounded,
                                    size: 14, color: AppColors.white),
                              ),
                            ),
                          ],
                        ),
                      ),
                      const SizedBox(width: 14),
                      Expanded(
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            Text(
                              context.tr(
                                'Build Your Worker Profile',
                                'உங்கள் பணியாளர் சுயவிவரத்தை உருவாக்குங்கள்',
                              ),
                              style: const TextStyle(
                                fontSize: 16,
                                fontWeight: FontWeight.w800,
                                color: AppColors.textDark,
                              ),
                            ),
                            const SizedBox(height: 4),
                            Text(
                              context.tr(
                                'Tap to upload a clear profile photograph so caterers recognize you.',
                                'கேட்டரர்கள் உங்களை அடையாளம் காண தெளிவான புகைப்படத்தைச் சேர்க்கவும்.',
                              ),
                              style: const TextStyle(
                                  fontSize: 12.5, color: AppColors.textMuted),
                            ),
                          ],
                        ),
                      ),
                    ],
                  ),
                ),
                const SizedBox(height: 14),
                Card(
                  child: Padding(
                    padding: const EdgeInsets.all(16),
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.stretch,
                      children: [
                        Text(
                          context.tr('Personal Details', 'தனிப்பட்ட விவரங்கள்'),
                          style: const TextStyle(fontSize: 15, fontWeight: FontWeight.w800),
                        ),
                        const SizedBox(height: 14),
                        AppTextField(
                          controller: _fullNameCtrl,
                          label: context.tr('Full Name *', 'முழு பெயர் *'),
                          prefixIcon: Icons.person_outline_rounded,
                          validator: (v) =>
                              AppValidators.requiredTr(context, v, 'Full name', 'முழு பெயர்'),
                        ),
                        const SizedBox(height: 14),
                        AppTextField(
                          controller: _mobileCtrl,
                          label: context.tr('Mobile Number *', 'மொபைல் எண் *'),
                          hint: '+919811122233',
                          prefixIcon: Icons.phone_android_rounded,
                          keyboardType: TextInputType.phone,
                          validator: (v) => AppValidators.mobileTr(context, v),
                          onChanged: (_) {
                            if (_otpSent || _otpVerified) {
                              setState(() {
                                _otpSent = false;
                                _otpVerified = false;
                                _otpCtrl.clear();
                              });
                            }
                          },
                        ),
                        const SizedBox(height: 14),
                        AppTextField(
                          controller: _emailCtrl,
                          label: context.tr('Email (Optional)', 'மின்னஞ்சல் (விருப்பம்)'),
                          prefixIcon: Icons.email_outlined,
                          keyboardType: TextInputType.emailAddress,
                          validator: (v) => AppValidators.emailTr(context, v),
                        ),
                        const SizedBox(height: 14),
                        AppTextField(
                          controller: _passwordCtrl,
                          label: context.tr(
                            'Password (min 8 chars) *',
                            'கடவுச்சொல் (குறைந்தது 8 எழுத்துகள்) *',
                          ),
                          prefixIcon: Icons.lock_outline_rounded,
                          obscureText: _obscurePassword,
                          validator: (v) => AppValidators.passwordTr(context, v),
                          suffixIcon: IconButton(
                            icon: Icon(_obscurePassword
                                ? Icons.visibility_off_outlined
                                : Icons.visibility_outlined),
                            onPressed: () =>
                                setState(() => _obscurePassword = !_obscurePassword),
                          ),
                        ),
                        const SizedBox(height: 14),
                        Row(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            Expanded(
                              child: InkWell(
                                onTap: _pickDob,
                                child: InputDecorator(
                                  decoration: InputDecoration(
                                    labelText: context.tr('Date of Birth', 'பிறந்த தேதி'),
                                    prefixIcon: const Icon(Icons.cake_outlined, size: 20),
                                  ),
                                  child: Text(
                                    _dob != null
                                        ? DateFormatter.formatDate(_dob!)
                                        : context.tr('Select DOB', 'தேதி தேர்வு'),
                                    maxLines: 1,
                                    overflow: TextOverflow.ellipsis,
                                    style: TextStyle(
                                      color: _dob != null
                                          ? AppColors.textDark
                                          : AppColors.textLight,
                                    ),
                                  ),
                                ),
                              ),
                            ),
                            const SizedBox(width: 12),
                            Expanded(
                              child: DropdownButtonFormField<String>(
                                initialValue: _gender,
                                isExpanded: true,
                                decoration: InputDecoration(
                                  labelText: context.tr('Gender (Optional)', 'பாலினம்'),
                                ),
                                items: [
                                  DropdownMenuItem(
                                    value: 'MALE',
                                    child: Text(
                                      context.l10n.genderLabel('MALE'),
                                      maxLines: 1,
                                      overflow: TextOverflow.ellipsis,
                                    ),
                                  ),
                                  DropdownMenuItem(
                                    value: 'FEMALE',
                                    child: Text(
                                      context.l10n.genderLabel('FEMALE'),
                                      maxLines: 1,
                                      overflow: TextOverflow.ellipsis,
                                    ),
                                  ),
                                  DropdownMenuItem(
                                    value: 'OTHER',
                                    child: Text(
                                      context.l10n.genderLabel('OTHER'),
                                      maxLines: 1,
                                      overflow: TextOverflow.ellipsis,
                                    ),
                                  ),
                                ],
                                onChanged: (v) => setState(() => _gender = v),
                              ),
                            ),
                          ],
                        ),
                      ],
                    ),
                  ),
                ),
                const SizedBox(height: 14),
                Card(
                  child: Padding(
                    padding: const EdgeInsets.all(16),
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.stretch,
                      children: [
                        Text(
                          context.tr('Location & Address', 'இருப்பிடம் & முகவரி'),
                          style: const TextStyle(fontSize: 15, fontWeight: FontWeight.w800),
                        ),
                        const SizedBox(height: 14),
                        AppTextField(
                          controller: _locationCtrl,
                          label: context.tr(
                            'Current Area / Location *',
                            'தற்போதைய பகுதி / இடம் *',
                          ),
                          prefixIcon: Icons.my_location_rounded,
                          validator: (v) => AppValidators.requiredTr(
                            context,
                            v,
                            'Current location',
                            'தற்போதைய இடம்',
                          ),
                        ),
                        const SizedBox(height: 10),
                        Row(
                          children: [
                            Expanded(
                              child: OutlinedButton.icon(
                                onPressed: _loadingLocation ? null : _detectLocation,
                                style: OutlinedButton.styleFrom(
                                  minimumSize: const Size(0, 46),
                                  backgroundColor:
                                      _lat != null ? AppColors.primaryGreenLight : null,
                                ),
                                icon: _loadingLocation
                                    ? const SizedBox(
                                        width: 16,
                                        height: 16,
                                        child: CircularProgressIndicator(strokeWidth: 2),
                                      )
                                    : Icon(
                                        _lat != null
                                            ? Icons.check_circle_rounded
                                            : Icons.gps_fixed_rounded,
                                        size: 18,
                                      ),
                                label: Text(
                                  _lat != null
                                      ? context.tr('GPS Fetched ✓', 'GPS பெறப்பட்டது ✓')
                                      : context.tr('Fetch GPS', 'GPS பெறு'),
                                  overflow: TextOverflow.ellipsis,
                                ),
                              ),
                            ),
                            const SizedBox(width: 10),
                            Expanded(
                              child: OutlinedButton.icon(
                                onPressed: _pickOnMap,
                                style: OutlinedButton.styleFrom(
                                  minimumSize: const Size(0, 46),
                                ),
                                icon: const Icon(Icons.map_rounded, size: 18),
                                label: Text(
                                  context.tr('Pick on Map', 'வரைபடத்தில் தேர்வு'),
                                  overflow: TextOverflow.ellipsis,
                                ),
                              ),
                            ),
                          ],
                        ),
                        const SizedBox(height: 14),
                        AppTextField(
                          controller: _cityCtrl,
                          label: context.tr('City *', 'நகரம் *'),
                          prefixIcon: Icons.location_city_rounded,
                          validator: (v) =>
                              AppValidators.requiredTr(context, v, 'City', 'நகரம்'),
                        ),
                        const SizedBox(height: 14),
                        AppTextField(
                          controller: _addressCtrl,
                          label: context.tr('Full Residential Address *', 'முழு வீட்டு முகவரி *'),
                          maxLines: 2,
                          validator: (v) =>
                              AppValidators.requiredTr(context, v, 'Address', 'முகவரி'),
                        ),
                      ],
                    ),
                  ),
                ),
                const SizedBox(height: 14),
                Card(
                  child: Padding(
                    padding: const EdgeInsets.all(16),
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.stretch,
                      children: [
                        Text(
                          context.tr(
                            'Skills, Languages & Emergency Contact',
                            'திறன்கள், மொழிகள் & அவசரத் தொடர்பு',
                          ),
                          style: const TextStyle(fontSize: 15, fontWeight: FontWeight.w800),
                        ),
                        const SizedBox(height: 12),
                        Text(
                          context.tr(
                            'Preferred Work Categories',
                            'விருப்பமான பணி பிரிவுகள்',
                          ),
                          style: const TextStyle(fontWeight: FontWeight.w700, fontSize: 13.5),
                        ),
                        const SizedBox(height: 8),
                        if (_allCategories.isEmpty)
                          Text(
                            context.tr(
                              'Categories load automatically when connected to the backend.',
                              'சர்வர் இணைந்தவுடன் பிரிவுகள் தானாகக் காண்பிக்கப்படும்.',
                            ),
                            style: const TextStyle(fontSize: 12.5, color: AppColors.textMuted),
                          )
                        else
                          Wrap(
                            spacing: 8,
                            runSpacing: 6,
                            children: _allCategories.map((cat) {
                              final selected = _selectedCategorySlugs.contains(cat.slug);
                              return FilterChip(
                                label: Text(context.l10n.category(cat.name)),
                                selected: selected,
                                onSelected: (val) {
                                  setState(() {
                                    if (val) {
                                      _selectedCategorySlugs.add(cat.slug);
                                    } else {
                                      _selectedCategorySlugs.remove(cat.slug);
                                    }
                                  });
                                },
                              );
                            }).toList(),
                          ),
                        const SizedBox(height: 16),
                        Text(
                          context.tr('Languages Known', 'தெரிந்த மொழிகள்'),
                          style: const TextStyle(fontWeight: FontWeight.w700, fontSize: 13.5),
                        ),
                        const SizedBox(height: 8),
                        Wrap(
                          spacing: 8,
                          runSpacing: 6,
                          children: AppConstants.commonLanguages.map((lang) {
                            final selected = _selectedLanguages.contains(lang);
                            return FilterChip(
                              label: Text(context.l10n.languageName(lang)),
                              selected: selected,
                              onSelected: (val) {
                                setState(() {
                                  if (val) {
                                    _selectedLanguages.add(lang);
                                  } else {
                                    _selectedLanguages.remove(lang);
                                  }
                                });
                              },
                            );
                          }).toList(),
                        ),
                        const SizedBox(height: 16),
                        Row(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            Expanded(
                              child: AppTextField(
                                controller: _emergencyNameCtrl,
                                label: context.tr('Emergency Name', 'அவசரத் தொடர்பு பெயர்'),
                              ),
                            ),
                            const SizedBox(width: 12),
                            Expanded(
                              child: AppTextField(
                                controller: _emergencyPhoneCtrl,
                                label: context.tr('Emergency Phone', 'அவசர எண்'),
                                keyboardType: TextInputType.phone,
                              ),
                            ),
                          ],
                        ),
                      ],
                    ),
                  ),
                ),
                const SizedBox(height: 14),
                Container(
                  padding: const EdgeInsets.all(16),
                  decoration: BoxDecoration(
                    color: _otpVerified ? AppColors.successLight : AppColors.white,
                    borderRadius: BorderRadius.circular(18),
                    border: Border.all(
                      color: _otpVerified ? AppColors.success : AppColors.border,
                    ),
                  ),
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.stretch,
                    children: [
                      Row(
                        children: [
                          Icon(
                            _otpVerified ? Icons.verified_rounded : Icons.sms_outlined,
                            color:
                                _otpVerified ? AppColors.success : AppColors.primaryGreen,
                            size: 20,
                          ),
                          const SizedBox(width: 8),
                          Expanded(
                            child: Text(
                              _otpVerified
                                  ? context.tr(
                                      'Mobile Number Verified',
                                      'மொபைல் எண் சரிபார்க்கப்பட்டது',
                                    )
                                  : context.tr(
                                      'Verify Mobile Number with OTP',
                                      'OTP மூலம் மொபைல் எண்ணை சரிபார்க்கவும்',
                                    ),
                              style: TextStyle(
                                fontWeight: FontWeight.w700,
                                color:
                                    _otpVerified ? AppColors.success : AppColors.textDark,
                              ),
                            ),
                          ),
                        ],
                      ),
                      if (!_otpVerified) ...[
                        const SizedBox(height: 10),
                        if (!_otpSent)
                          PrimaryButton(
                            label: context.tr('Send OTP', 'OTP அனுப்பு'),
                            outlined: true,
                            isLoading: _sendingOtp,
                            icon: Icons.send_to_mobile_rounded,
                            onPressed: _sendOtp,
                          )
                        else ...[
                          Row(
                            crossAxisAlignment: CrossAxisAlignment.start,
                            children: [
                              Expanded(
                                child: AppTextField(
                                  controller: _otpCtrl,
                                  label: context.tr(
                                    'Enter 6-Digit OTP *',
                                    '6 இலக்க OTP உள்ளிடவும் *',
                                  ),
                                  keyboardType: TextInputType.number,
                                  prefixIcon: Icons.password_rounded,
                                ),
                              ),
                              const SizedBox(width: 10),
                              SizedBox(
                                height: 52,
                                child: ElevatedButton(
                                  onPressed: _verifyingOtp ? null : _verifyOtp,
                                  style: ElevatedButton.styleFrom(
                                      minimumSize: const Size(104, 52)),
                                  child: _verifyingOtp
                                      ? const SizedBox(
                                          width: 18,
                                          height: 18,
                                          child: CircularProgressIndicator(
                                            strokeWidth: 2,
                                            color: AppColors.white,
                                          ),
                                        )
                                      : Text(
                                          context.tr('Verify OTP', 'சரிபார்'),
                                          maxLines: 1,
                                          overflow: TextOverflow.ellipsis,
                                        ),
                                ),
                              ),
                            ],
                          ),
                          Align(
                            alignment: Alignment.centerRight,
                            child: TextButton(
                              onPressed: _sendingOtp ? null : _sendOtp,
                              child: Text(context.tr('Resend OTP', 'மீண்டும் அனுப்பு')),
                            ),
                          ),
                        ],
                      ],
                    ],
                  ),
                ),
                const SizedBox(height: 16),
                PrimaryButton(
                  label: context.tr(
                    'Create Worker Account',
                    'பணியாளர் கணக்கை உருவாக்கு',
                  ),
                  isLoading: isBusy,
                  onPressed: _otpVerified ? _submit : null,
                ),
                if (!_otpVerified) ...[
                  const SizedBox(height: 6),
                  Text(
                    context.tr(
                      'Verify your mobile OTP above to enable Create Worker Account.',
                      'கணக்கை உருவாக்க மேலே உள்ள மொபைல் OTP சரிபார்ப்பை முடிக்கவும்.',
                    ),
                    textAlign: TextAlign.center,
                    style: const TextStyle(fontSize: 12, color: AppColors.textMuted),
                  ),
                ],
                const SizedBox(height: 12),
                TextButton(
                  onPressed: () => context.pushReplacement('/login/WORKER'),
                  child: Text(
                    context.tr(
                      'Already registered? Sign In',
                      'ஏற்கனவே கணக்கு உள்ளதா? உள்நுழைக',
                    ),
                  ),
                ),
              ],
            ),
          ),
        ),
      ),
    );
  }
}
