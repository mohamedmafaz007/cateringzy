import 'dart:io';
import 'package:flutter/foundation.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:image_picker/image_picker.dart';
import '../../../core/constants/app_constants.dart';
import '../../../core/l10n/app_l10n.dart';
import '../../../core/network/dio_client.dart';
import '../../../core/utils/location_helper.dart';
import '../../../core/utils/validators.dart';
import '../../../core/widgets/app_text_field.dart';
import '../../../core/widgets/language_switcher.dart';
import '../../../core/widgets/map_location_picker.dart';
import '../../../core/widgets/primary_button.dart';
import '../../../data/repositories/auth_repository.dart';
import '../../../data/repositories/shared_repository.dart';
import '../providers/auth_provider.dart';

class OwnerRegisterScreen extends ConsumerStatefulWidget {
  const OwnerRegisterScreen({super.key});

  @override
  ConsumerState<OwnerRegisterScreen> createState() => _OwnerRegisterScreenState();
}

class _OwnerRegisterScreenState extends ConsumerState<OwnerRegisterScreen> {
  final _formKey = GlobalKey<FormState>();
  final _fullNameCtrl = TextEditingController();
  final _businessNameCtrl = TextEditingController();
  final _mobileCtrl = TextEditingController();
  final _emailCtrl = TextEditingController();
  final _passwordCtrl = TextEditingController();
  final _addressCtrl = TextEditingController();
  final _cityCtrl = TextEditingController();
  final _stateCtrl = TextEditingController();
  final _postalCtrl = TextEditingController();
  final _otpCtrl = TextEditingController();

  bool _obscurePassword = true;
  bool _otpSent = false;
  bool _otpVerified = false;
  bool _sendingOtp = false;
  bool _fetchingGps = false;
  double? _lat;
  double? _lng;
  XFile? _pickedImageFile;

  @override
  void dispose() {
    _fullNameCtrl.dispose();
    _businessNameCtrl.dispose();
    _mobileCtrl.dispose();
    _emailCtrl.dispose();
    _passwordCtrl.dispose();
    _addressCtrl.dispose();
    _cityCtrl.dispose();
    _stateCtrl.dispose();
    _postalCtrl.dispose();
    _otpCtrl.dispose();
    super.dispose();
  }

  void _applyOwnerLocation(LocationResult loc) {
    setState(() {
      _lat = loc.latitude;
      _lng = loc.longitude;
      if (loc.fullAddress != null && loc.fullAddress!.isNotEmpty) {
        _addressCtrl.text = loc.fullAddress!;
      } else if (loc.bestLabel != null && loc.bestLabel!.isNotEmpty) {
        _addressCtrl.text = loc.bestLabel!;
      }
      if (loc.city != null && loc.city!.isNotEmpty) {
        _cityCtrl.text = loc.city!;
      }
      if (loc.state != null && loc.state!.isNotEmpty) {
        _stateCtrl.text = loc.state!;
      }
      if (loc.postalCode != null && loc.postalCode!.isNotEmpty) {
        _postalCtrl.text = loc.postalCode!;
      }
    });
  }

  Future<void> _fetchOwnerGps() async {
    setState(() => _fetchingGps = true);
    try {
      final res = await LocationHelper.fetchCurrentLocation(dio: ref.read(dioProvider));
      if (!mounted) return;
      if (res.isSuccess) {
        final loc = res.location!;
        _applyOwnerLocation(loc);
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
          onPickOnMap: _pickOwnerOnMap,
        );
      }
    } finally {
      if (mounted) setState(() => _fetchingGps = false);
    }
  }

  Future<void> _pickOwnerOnMap() async {
    final picked = await showMapLocationPickerSheet(
      context: context,
      dio: ref.read(dioProvider),
      initialLatitude: _lat,
      initialLongitude: _lng,
      title: context.tr(
        'Pin Business Location on Map',
        'நிறுவன இடத்தை வரைபடத்தில் தேர்வு செய்க',
      ),
    );
    if (!mounted || picked == null) return;
    _applyOwnerLocation(picked);
  }

  Future<void> _pickImage() async {
    final picker = ImagePicker();
    final file =
        await picker.pickImage(source: ImageSource.gallery, maxWidth: 1024, imageQuality: 85);
    if (file != null) {
      setState(() => _pickedImageFile = file);
    }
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
    try {
      final ok = await ref.read(authRepositoryProvider).verifyOtp(
            mobileNumber: _mobileCtrl.text.trim(),
            purpose: 'REGISTER',
            otp: _otpCtrl.text.trim(),
          );
      if (!mounted) return;
      if (ok) {
        setState(() => _otpVerified = true);
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(
            content: Text(
              context.tr('Mobile number verified!', 'மொபைல் எண் சரிபார்க்கப்பட்டது!'),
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
    }
  }

  Future<void> _submit() async {
    if (!(_formKey.currentState?.validate() ?? false)) return;
    FocusScope.of(context).unfocus();

    final payload = <String, dynamic>{
      'fullName': _fullNameCtrl.text.trim(),
      'businessName': _businessNameCtrl.text.trim(),
      'mobileNumber': _mobileCtrl.text.trim(),
      if (_emailCtrl.text.trim().isNotEmpty) 'email': _emailCtrl.text.trim(),
      'password': _passwordCtrl.text,
      'businessAddress': _addressCtrl.text.trim(),
      if (_cityCtrl.text.trim().isNotEmpty) 'city': _cityCtrl.text.trim(),
      if (_stateCtrl.text.trim().isNotEmpty) 'state': _stateCtrl.text.trim(),
      if (_postalCtrl.text.trim().isNotEmpty) 'postalCode': _postalCtrl.text.trim(),
      if (_otpCtrl.text.trim().length == 6 && !_otpVerified) 'otp': _otpCtrl.text.trim(),
    };

    final ok = await ref.read(authProvider.notifier).registerOwner(payload);
    if (!mounted) return;
    if (ok && _pickedImageFile != null) {
      try {
        final url =
            await ref.read(sharedRepositoryProvider).uploadProfileImage(_pickedImageFile!);
        await ref.read(authRepositoryProvider).dio.patch('/owner/profile', data: {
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
        title: Text(context.tr('Owner Registration', 'உரிமையாளர் பதிவு')),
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
                    color: AppColors.cardPeach,
                    borderRadius: BorderRadius.circular(20),
                  ),
                  child: Row(
                    children: [
                      GestureDetector(
                        onTap: _pickImage,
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
                                  ? const Icon(Icons.storefront_rounded,
                                      size: 32, color: AppColors.primaryGreen)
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
                                'Set Up Your Catering Brand',
                                'உங்கள் கேட்டரிங் நிறுவனத்தை உருவாக்குங்கள்',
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
                                'Tap camera icon to add business logo or photo (optional).',
                                'நிறுவன இலச்சினை அல்லது படத்தைச் சேர்க்க கேமராவைத் தட்டவும் (விருப்பம்).',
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
                          context.tr(
                            'Owner & Business Details',
                            'உரிமையாளர் & நிறுவன விவரங்கள்',
                          ),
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
                          controller: _businessNameCtrl,
                          label: context.tr(
                            'Catering Business Name *',
                            'கேட்டரிங் நிறுவனப் பெயர் *',
                          ),
                          prefixIcon: Icons.business_rounded,
                          validator: (v) => AppValidators.requiredTr(
                            context,
                            v,
                            'Business name',
                            'நிறுவனப் பெயர்',
                          ),
                        ),
                        const SizedBox(height: 14),
                        AppTextField(
                          controller: _mobileCtrl,
                          label: context.tr('Mobile Number *', 'மொபைல் எண் *'),
                          hint: '+919876543210',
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
                          label: context.tr(
                            'Email Address (Optional)',
                            'மின்னஞ்சல் (விருப்பம்)',
                          ),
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
                          context.tr('Business Location', 'நிறுவன முகவரி'),
                          style: const TextStyle(fontSize: 15, fontWeight: FontWeight.w800),
                        ),
                        const SizedBox(height: 14),
                        AppTextField(
                          controller: _addressCtrl,
                          label: context.tr('Business Address *', 'நிறுவன முகவரி *'),
                          prefixIcon: Icons.location_on_outlined,
                          maxLines: 2,
                          validator: (v) => AppValidators.requiredTr(
                            context,
                            v,
                            'Business address',
                            'நிறுவன முகவரி',
                          ),
                        ),
                        const SizedBox(height: 10),
                        Row(
                          children: [
                            Expanded(
                              child: OutlinedButton.icon(
                                onPressed: _fetchingGps ? null : _fetchOwnerGps,
                                style: OutlinedButton.styleFrom(
                                  minimumSize: const Size(0, 44),
                                  backgroundColor:
                                      _lat != null ? AppColors.primaryGreenLight : null,
                                ),
                                icon: _fetchingGps
                                    ? const SizedBox(
                                        width: 16,
                                        height: 16,
                                        child: CircularProgressIndicator(strokeWidth: 2),
                                      )
                                    : Icon(
                                        _lat != null
                                            ? Icons.check_circle_rounded
                                            : Icons.my_location_rounded,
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
                                onPressed: _pickOwnerOnMap,
                                style: OutlinedButton.styleFrom(
                                  minimumSize: const Size(0, 44),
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
                        Row(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            Expanded(
                              child: AppTextField(
                                controller: _cityCtrl,
                                label: context.tr('City', 'நகரம்'),
                              ),
                            ),
                            const SizedBox(width: 12),
                            Expanded(
                              child: AppTextField(
                                controller: _stateCtrl,
                                label: context.tr('State', 'மாநிலம்'),
                              ),
                            ),
                          ],
                        ),
                        const SizedBox(height: 14),
                        AppTextField(
                          controller: _postalCtrl,
                          label: context.tr('Postal Code', 'அஞ்சல் குறியீடு'),
                          keyboardType: TextInputType.number,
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
                                    'Enter 6-Digit OTP',
                                    '6 இலக்க OTP உள்ளிடவும்',
                                  ),
                                  keyboardType: TextInputType.number,
                                ),
                              ),
                              const SizedBox(width: 10),
                              SizedBox(
                                height: 52,
                                child: ElevatedButton(
                                  onPressed: _verifyOtp,
                                  style: ElevatedButton.styleFrom(
                                      minimumSize: const Size(104, 52)),
                                  child: Text(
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
                const SizedBox(height: 18),
                PrimaryButton(
                  label: context.tr('Create Owner Account', 'உரிமையாளர் கணக்கை உருவாக்கு'),
                  isLoading: isBusy,
                  onPressed: _submit,
                ),
                const SizedBox(height: 10),
                TextButton(
                  onPressed: () => context.pushReplacement('/login/OWNER'),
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
