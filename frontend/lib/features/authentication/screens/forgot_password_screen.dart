import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import '../../../core/constants/app_constants.dart';
import '../../../core/l10n/app_l10n.dart';
import '../../../core/utils/validators.dart';
import '../../../core/widgets/app_text_field.dart';
import '../../../core/widgets/international_phone_field.dart';
import '../../../core/widgets/language_switcher.dart';
import '../../../core/widgets/primary_button.dart';
import '../../../data/repositories/auth_repository.dart';
import '../widgets/mobile_verification_card.dart';

class ForgotPasswordScreen extends ConsumerStatefulWidget {
  const ForgotPasswordScreen({super.key});

  @override
  ConsumerState<ForgotPasswordScreen> createState() => _ForgotPasswordScreenState();
}

class _ForgotPasswordScreenState extends ConsumerState<ForgotPasswordScreen> {
  final _formKey = GlobalKey<FormState>();
  final _mobileCtrl = TextEditingController();
  final _otpCtrl = TextEditingController();
  final _newPassCtrl = TextEditingController();
  String _countryCode = 'IN';
  bool _otpSent = false;
  bool _whatsappVerified = false;
  WhatsappVerificationResult? _whatsappVerification;
  bool _busy = false;
  bool _obscurePassword = true;

  @override
  void dispose() {
    _mobileCtrl.dispose();
    _otpCtrl.dispose();
    _newPassCtrl.dispose();
    super.dispose();
  }

  Future<void> _sendOtp() async {
    final err = AppValidators.mobileTr(
      context,
      _mobileCtrl.text,
      isoCountryCode: _countryCode,
    );
    if (err != null) {
      ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(err)));
      return;
    }
    final normalized = AppValidators.parsePhoneToE164(
          _mobileCtrl.text.trim(),
          isoCountryCode: _countryCode,
        ) ??
        _mobileCtrl.text.trim();
    setState(() => _busy = true);
    try {
      final res =
          await ref.read(authRepositoryProvider).forgotPassword(normalized);
      if (!mounted) return;
      setState(() => _otpSent = true);
      final devCode = res['devOtpPreview'];
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(
          content: Text(
            devCode != null
                ? context.tr(
                    'Reset OTP sent! Dev preview: $devCode',
                    'மீட்டமைப்பு OTP அனுப்பப்பட்டது! (சோதனை குறியீடு: $devCode)',
                  )
                : context.tr(
                    'Reset OTP sent to your mobile number',
                    'உங்கள் மொபைல் எண்ணுக்கு OTP அனுப்பப்பட்டது',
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
      if (mounted) setState(() => _busy = false);
    }
  }

  Future<void> _resetPassword() async {
    if (!(_formKey.currentState?.validate() ?? false)) return;
    final normalized = AppValidators.parsePhoneToE164(
          _mobileCtrl.text.trim(),
          isoCountryCode: _countryCode,
        ) ??
        _mobileCtrl.text.trim();
    setState(() => _busy = true);
    try {
      await ref.read(authRepositoryProvider).resetPassword(
            mobileNumber: _whatsappVerification?.phoneE164 ?? normalized,
            otp: _whatsappVerified ? null : _otpCtrl.text.trim(),
            whatsappChallengeId: _whatsappVerification?.challengeId,
            whatsappSessionToken: _whatsappVerification?.sessionToken,
            newPassword: _newPassCtrl.text,
          );
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(
          content: Text(
            context.tr(
              'Password reset successfully. Please sign in.',
              'கடவுச்சொல் மாற்றப்பட்டது. தயவுசெய்து உள்நுழையவும்.',
            ),
          ),
          backgroundColor: AppColors.success,
        ),
      );
      context.pop();
    } catch (e) {
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(content: Text(e.toString()), backgroundColor: AppColors.error),
        );
      }
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      backgroundColor: AppColors.background,
      appBar: AppBar(
        title: Text(context.tr('Reset Password', 'கடவுச்சொல் மீட்டமைப்பு')),
        actions: const [
          Padding(
            padding: EdgeInsets.only(right: 12),
            child: Center(child: LanguageSwitcherPill()),
          ),
        ],
      ),
      body: SafeArea(
        child: SingleChildScrollView(
          padding: const EdgeInsets.all(16),
          child: Form(
            key: _formKey,
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                Container(
                  padding: const EdgeInsets.all(18),
                  decoration: BoxDecoration(
                    color: AppColors.cardSky,
                    borderRadius: BorderRadius.circular(20),
                  ),
                  child: Row(
                    children: [
                      const CircleAvatar(
                        radius: 26,
                        backgroundColor: AppColors.white,
                        child: Icon(Icons.lock_reset_rounded,
                            size: 28, color: AppColors.primaryGreen),
                      ),
                      const SizedBox(width: 14),
                      Expanded(
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            Text(
                              context.tr('Account Recovery', 'கணக்கு மீட்பு'),
                              style: const TextStyle(
                                  fontSize: 16, fontWeight: FontWeight.w800),
                            ),
                            const SizedBox(height: 4),
                            Text(
                              context.tr(
                                'Verify your registered mobile number with a 6-digit OTP.',
                                'பதிவுசெய்த மொபைல் எண்ணை 6 இலக்க OTP மூலம் சரிபார்க்கவும்.',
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
                        InternationalPhoneField(
                          controller: _mobileCtrl,
                          label: context.tr(
                            'Registered Mobile Number',
                            'பதிவுசெய்த மொபைல் எண்',
                          ),
                          initialCountryCode: _countryCode,
                          onCountryChanged: (code) {
                            setState(() {
                              _countryCode = code;
                              _whatsappVerified = false;
                              _whatsappVerification = null;
                            });
                          },
                          onChanged: (_) {
                            if (_whatsappVerified || _otpSent) {
                              setState(() {
                                _whatsappVerified = false;
                                _whatsappVerification = null;
                                _otpSent = false;
                              });
                            }
                          },
                        ),
                        const SizedBox(height: 16),
                        if (!_otpSent && !_whatsappVerified) ...[
                          MobileVerificationCard(
                            purpose: 'PASSWORD_RESET',
                            getRawMobile: () => _mobileCtrl.text.trim(),
                            getCountryCode: () => _countryCode,
                            isVerified: _whatsappVerified,
                            onWhatsappVerified: (res) {
                              setState(() {
                                _whatsappVerification = res;
                                _whatsappVerified = true;
                              });
                            },
                            onSmsOtpVerified: (code) {
                              if (code != null) _otpCtrl.text = code;
                              setState(() => _otpSent = true);
                            },
                          ),
                          const SizedBox(height: 10),
                          TextButton.icon(
                            onPressed: _busy ? null : _sendOtp,
                            icon: const Icon(Icons.sms_outlined, size: 18),
                            label: Text(
                              context.tr(
                                'Or Send Reset OTP via SMS',
                                'அல்லது SMS வழியாக OTP அனுப்புக',
                              ),
                            ),
                          ),
                        ] else ...[
                          if (!_whatsappVerified) ...[
                            AppTextField(
                              controller: _otpCtrl,
                              label: context.tr('6-Digit OTP', '6 இலக்க OTP'),
                              prefixIcon: Icons.sms_outlined,
                              keyboardType: TextInputType.number,
                              validator: (v) => (v == null || v.trim().length != 6)
                                  ? context.tr(
                                      'Enter 6-digit OTP',
                                      '6 இலக்க OTP ஐ உள்ளிடவும்',
                                    )
                                  : null,
                            ),
                            const SizedBox(height: 14),
                          ],
                          AppTextField(
                            controller: _newPassCtrl,
                            label: context.tr(
                              'New Password (min 8 chars)',
                              'புதிய கடவுச்சொல் (குறைந்தது 8 எழுத்துகள்)',
                            ),
                            prefixIcon: Icons.lock_reset_rounded,
                            obscureText: _obscurePassword,
                            validator: (v) => AppValidators.passwordTr(context, v),
                            suffixIcon: IconButton(
                              icon: Icon(
                                _obscurePassword
                                    ? Icons.visibility_off_outlined
                                    : Icons.visibility_outlined,
                              ),
                              onPressed: () =>
                                  setState(() => _obscurePassword = !_obscurePassword),
                            ),
                          ),
                          const SizedBox(height: 20),
                          PrimaryButton(
                            label: context.tr(
                              'Reset Password',
                              'கடவுச்சொல்லை மாற்றுக',
                            ),
                            isLoading: _busy,
                            onPressed: _resetPassword,
                          ),
                        ],
                      ],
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
