import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import '../../../core/constants/app_constants.dart';
import '../../../core/l10n/app_l10n.dart';
import '../../../core/widgets/app_text_field.dart';
import '../../../core/widgets/cateringzy_logo.dart';
import '../../../core/widgets/language_switcher.dart';
import '../../../core/widgets/primary_button.dart';
import '../../../data/repositories/auth_repository.dart';
import '../providers/auth_provider.dart';

class OtpVerificationScreen extends ConsumerStatefulWidget {
  const OtpVerificationScreen({super.key});

  @override
  ConsumerState<OtpVerificationScreen> createState() =>
      _OtpVerificationScreenState();
}

class _OtpVerificationScreenState extends ConsumerState<OtpVerificationScreen> {
  final _otpCtrl = TextEditingController();
  bool _otpSent = false;
  bool _sending = false;
  bool _verifying = false;

  @override
  void dispose() {
    _otpCtrl.dispose();
    super.dispose();
  }

  Future<void> _sendOtp() async {
    final mobile = ref.read(authProvider).user?.mobileNumber;
    if (mobile == null || mobile.isEmpty) return;

    setState(() => _sending = true);
    try {
      final res = await ref.read(authRepositoryProvider).sendOtp(
            mobileNumber: mobile,
            purpose: 'LOGIN',
          );
      if (!mounted) return;
      setState(() => _otpSent = true);
      final devCode = res['devOtpPreview'];
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(
          content: Text(
            devCode != null
                ? context.tr(
                    'Verification OTP sent! Dev code: $devCode',
                    'சரிபார்ப்பு OTP அனுப்பப்பட்டது! (சோதனை குறியீடு: $devCode)',
                  )
                : context.tr(
                    'Verification OTP sent to $mobile',
                    '$mobile எண்ணுக்கு சரிபார்ப்பு OTP அனுப்பப்பட்டது',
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
      if (mounted) setState(() => _sending = false);
    }
  }

  Future<void> _verifyOtp() async {
    final mobile = ref.read(authProvider).user?.mobileNumber;
    final code = _otpCtrl.text.trim();
    if (mobile == null || code.length != 6) {
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(
          content: Text(
            context.tr(
              'Please enter the 6-digit OTP code',
              '6 இலக்க OTP குறியீட்டை உள்ளிடவும்',
            ),
          ),
        ),
      );
      return;
    }

    setState(() => _verifying = true);
    try {
      final verified = await ref.read(authRepositoryProvider).verifyOtp(
            mobileNumber: mobile,
            purpose: 'LOGIN',
            otp: code,
          );
      if (!mounted) return;
      if (verified) {
        await ref.read(authProvider.notifier).refreshUser();
      }
    } catch (e) {
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(content: Text(e.toString()), backgroundColor: AppColors.error),
        );
      }
    } finally {
      if (mounted) setState(() => _verifying = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final user = ref.watch(authProvider).user;

    return Scaffold(
      backgroundColor: AppColors.background,
      appBar: AppBar(
        title: Text(
          context.tr('Verify Mobile Number', 'மொபைல் சரிபார்ப்பு'),
          overflow: TextOverflow.ellipsis,
        ),
        actions: [
          const Center(child: LanguageSwitcherPill()),
          Padding(
            padding: const EdgeInsets.only(right: 4),
            child: TextButton(
              onPressed: () => ref.read(authProvider.notifier).logout(),
              style: TextButton.styleFrom(
                padding: const EdgeInsets.symmetric(horizontal: 10),
              ),
              child: Text(context.tr('Sign Out', 'வெளியேறு')),
            ),
          ),
        ],
      ),
      body: SafeArea(
        child: SingleChildScrollView(
          padding: const EdgeInsets.all(16),
          child: Card(
            child: Padding(
              padding: const EdgeInsets.all(18),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [
                  const Center(child: CateringzyLogo(size: 84, showShadow: true)),
                  const SizedBox(height: 16),
                  Text(
                    context.tr(
                      'Mobile Verification Required',
                      'மொபைல் எண் சரிபார்ப்பு அவசியம்',
                    ),
                    textAlign: TextAlign.center,
                    style: const TextStyle(
                      fontSize: 19,
                      fontWeight: FontWeight.w800,
                      color: AppColors.textDark,
                    ),
                  ),
                  const SizedBox(height: 8),
                  Text(
                    context.tr(
                      'Please verify ${user?.mobileNumber ?? 'your mobile number'} via 6-digit OTP to unlock your Cateringzy account.',
                      'உங்கள் கேட்டரிங்ஜி கணக்கைத் திறக்க ${user?.mobileNumber ?? 'மொபைல் எண்ணை'} 6 இலக்க OTP மூலம் சரிபார்க்கவும்.',
                    ),
                    textAlign: TextAlign.center,
                    style: const TextStyle(
                      fontSize: 13.5,
                      color: AppColors.textMuted,
                      height: 1.4,
                    ),
                  ),
                  const SizedBox(height: 20),
                  OutlinedButton.icon(
                    onPressed: _sending ? null : _sendOtp,
                    icon: _sending
                        ? const SizedBox(
                            width: 16,
                            height: 16,
                            child: CircularProgressIndicator(strokeWidth: 2),
                          )
                        : const Icon(Icons.sms_outlined),
                    label: Text(
                      _otpSent
                          ? context.tr('Resend OTP', 'OTP மீண்டும் அனுப்பு')
                          : context.tr('Send Verification OTP', 'சரிபார்ப்பு OTP அனுப்பு'),
                    ),
                  ),
                  if (_otpSent) ...[
                    const SizedBox(height: 16),
                    AppTextField(
                      controller: _otpCtrl,
                      label: context.tr('6-Digit OTP Code', '6 இலக்க OTP குறியீடு'),
                      keyboardType: TextInputType.number,
                      prefixIcon: Icons.lock_clock_outlined,
                    ),
                    const SizedBox(height: 16),
                    PrimaryButton(
                      label: context.tr(
                        'Verify Mobile Number',
                        'மொபைல் எண்ணை சரிபார்க்கவும்',
                      ),
                      isLoading: _verifying,
                      onPressed: _verifyOtp,
                    ),
                  ],
                ],
              ),
            ),
          ),
        ),
      ),
    );
  }
}
