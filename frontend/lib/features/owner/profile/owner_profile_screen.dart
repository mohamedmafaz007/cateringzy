import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:image_picker/image_picker.dart';
import '../../../core/constants/app_constants.dart';
import '../../../core/l10n/app_l10n.dart';
import '../../../core/network/dio_client.dart';
import '../../../core/utils/location_helper.dart';
import '../../../core/widgets/app_text_field.dart';
import '../../../core/widgets/confirm_dialog.dart';
import '../../../core/widgets/language_switcher.dart';
import '../../../core/widgets/map_location_picker.dart';
import '../../../core/widgets/primary_button.dart';
import '../../../core/widgets/state_views.dart';
import '../../../data/models/user_models.dart';
import '../../../data/repositories/auth_repository.dart';
import '../../../data/repositories/owner_repository.dart';
import '../../../data/repositories/shared_repository.dart';
import '../../authentication/providers/auth_provider.dart';

class OwnerProfileScreen extends ConsumerStatefulWidget {
  const OwnerProfileScreen({super.key});

  @override
  ConsumerState<OwnerProfileScreen> createState() => _OwnerProfileScreenState();
}

class _OwnerProfileScreenState extends ConsumerState<OwnerProfileScreen> {
  final _formKey = GlobalKey<FormState>();
  final _nameCtrl = TextEditingController();
  final _businessCtrl = TextEditingController();
  final _emailCtrl = TextEditingController();
  final _addressCtrl = TextEditingController();
  final _cityCtrl = TextEditingController();
  final _descCtrl = TextEditingController();

  OwnerProfileModel? _profile;
  bool _loading = true;
  bool _saving = false;
  bool _fetchingGps = false;
  double? _lat;
  double? _lng;
  String? _error;

  @override
  void initState() {
    super.initState();
    _load();
  }

  Future<void> _load() async {
    setState(() {
      _loading = true;
      _error = null;
    });
    try {
      final p = await ref.read(ownerRepositoryProvider).getProfile();
      final user = ref.read(authProvider).user;
      if (!mounted) return;
      _profile = p;
      _nameCtrl.text = p.fullName;
      _businessCtrl.text = p.businessName;
      _emailCtrl.text = user?.email ?? '';
      _addressCtrl.text = p.businessAddress;
      _cityCtrl.text = p.city ?? '';
      _descCtrl.text = p.businessDescription ?? '';
    } catch (e) {
      if (mounted) _error = e.toString();
    } finally {
      if (mounted) setState(() => _loading = false);
    }
  }

  @override
  void dispose() {
    _nameCtrl.dispose();
    _businessCtrl.dispose();
    _emailCtrl.dispose();
    _addressCtrl.dispose();
    _cityCtrl.dispose();
    _descCtrl.dispose();
    super.dispose();
  }

  void _applyProfileLocation(LocationResult loc) {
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
    });
  }

  Future<void> _fetchOwnerProfileGps() async {
    setState(() => _fetchingGps = true);
    try {
      final res = await LocationHelper.fetchCurrentLocation(dio: ref.read(dioProvider));
      if (!mounted) return;
      if (res.isSuccess) {
        final loc = res.location!;
        _applyProfileLocation(loc);
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(
            content: Text(
              loc.bestLabel != null
                  ? '${context.tr('Location updated', 'இருப்பிடம் புதுப்பிக்கப்பட்டது')}: ${loc.bestLabel}'
                  : context.tr('GPS location captured', 'GPS இருப்பிடம் பெறப்பட்டது'),
            ),
            backgroundColor: AppColors.primaryGreen,
          ),
        );
      } else {
        LocationHelper.showLocationError(
          context,
          res.status,
          onPickOnMap: _pickOwnerProfileOnMap,
        );
      }
    } finally {
      if (mounted) setState(() => _fetchingGps = false);
    }
  }

  Future<void> _pickOwnerProfileOnMap() async {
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
    _applyProfileLocation(picked);
  }

  Future<void> _uploadPhoto() async {
    final file = await ImagePicker().pickImage(source: ImageSource.gallery, maxWidth: 1024);
    if (file == null) return;
    try {
      final url = await ref.read(sharedRepositoryProvider).uploadProfileImage(file);
      await ref.read(ownerRepositoryProvider).updateProfile({'profileImageUrl': url});
      _load();
    } catch (e) {
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(content: Text(e.toString()), backgroundColor: AppColors.error),
        );
      }
    }
  }

  Future<void> _save() async {
    if (!(_formKey.currentState?.validate() ?? false)) return;
    setState(() => _saving = true);
    try {
      await ref.read(ownerRepositoryProvider).updateProfile({
        'fullName': _nameCtrl.text.trim(),
        'businessName': _businessCtrl.text.trim(),
        if (_emailCtrl.text.trim().isNotEmpty) 'email': _emailCtrl.text.trim(),
        'businessAddress': _addressCtrl.text.trim(),
        'city': _cityCtrl.text.trim(),
        'businessDescription': _descCtrl.text.trim(),
      });
      await ref.read(authProvider.notifier).refreshUser();
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(
          content: Text(context.tr('Profile updated', 'சுயவிவரம் புதுப்பிக்கப்பட்டது')),
          backgroundColor: AppColors.success,
        ),
      );
      _load();
    } catch (e) {
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(content: Text(e.toString()), backgroundColor: AppColors.error),
        );
      }
    } finally {
      if (mounted) setState(() => _saving = false);
    }
  }

  Future<void> _showChangePasswordDialog() async {
    await showChangePasswordDialog(
      context,
      onUpdate: (currentPassword, newPassword) async {
        await ref.read(authRepositoryProvider).changePassword(
              currentPassword: currentPassword,
              newPassword: newPassword,
            );
      },
    );
  }

  @override
  Widget build(BuildContext context) {
    final user = ref.watch(authProvider).user;

    return Scaffold(
      backgroundColor: AppColors.background,
      appBar: AppBar(
        title: Text(context.tr('Owner Profile', 'உரிமையாளர் சுயவிவரம்')),
        actions: const [
          Padding(
            padding: EdgeInsets.only(right: 12),
            child: Center(child: LanguageSwitcherPill()),
          ),
        ],
      ),
      body: SafeArea(
        child: _loading
            ? const SkeletonListView()
            : _error != null
                ? ErrorStateView(message: _error!, onRetry: _load)
                : SingleChildScrollView(
                    padding: const EdgeInsets.all(16),
                    child: Form(
                      key: _formKey,
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.stretch,
                        children: [
                          Container(
                            padding: const EdgeInsets.all(18),
                            decoration: BoxDecoration(
                              color: AppColors.emeraldFeature,
                              borderRadius: BorderRadius.circular(22),
                            ),
                            child: Column(
                              children: [
                                GestureDetector(
                                  onTap: _uploadPhoto,
                                  child: Stack(
                                    children: [
                                      CircleAvatar(
                                        radius: 44,
                                        backgroundColor: AppColors.white,
                                        backgroundImage: _profile?.profileImageUrl != null
                                            ? NetworkImage(_profile!.profileImageUrl!)
                                            : null,
                                        child: _profile?.profileImageUrl == null
                                            ? const Icon(Icons.storefront_rounded,
                                                size: 38, color: AppColors.primaryGreen)
                                            : null,
                                      ),
                                      const Positioned(
                                        bottom: 0,
                                        right: 0,
                                        child: CircleAvatar(
                                          radius: 14,
                                          backgroundColor: AppColors.accentGold,
                                          child: Icon(Icons.camera_alt_rounded,
                                              size: 15, color: AppColors.textDark),
                                        ),
                                      ),
                                    ],
                                  ),
                                ),
                                const SizedBox(height: 12),
                                Text(
                                  _profile?.businessName ??
                                      context.tr('Catering Business', 'கேட்டரிங் நிறுவனம்'),
                                  textAlign: TextAlign.center,
                                  style: const TextStyle(
                                    color: AppColors.white,
                                    fontSize: 18,
                                    fontWeight: FontWeight.w800,
                                  ),
                                ),
                                const SizedBox(height: 4),
                                Text(
                                  '${context.tr('Profile Completion', 'சுயவிவர நிறைவு')}: ${_profile?.profileCompletionPercent ?? 0}% • ${user?.mobileNumber ?? ''}',
                                  textAlign: TextAlign.center,
                                  style: TextStyle(
                                    fontSize: 12.5,
                                    color: AppColors.white.withValues(alpha: 0.85),
                                  ),
                                ),
                                const SizedBox(height: 10),
                                ClipRRect(
                                  borderRadius: BorderRadius.circular(8),
                                  child: LinearProgressIndicator(
                                    value: ((_profile?.profileCompletionPercent ?? 0) / 100)
                                        .clamp(0, 1),
                                    color: AppColors.accentGold,
                                    backgroundColor: AppColors.white.withValues(alpha: 0.2),
                                    minHeight: 7,
                                  ),
                                ),
                              ],
                            ),
                          ),
                          const SizedBox(height: 14),
                          const LanguageContinueCard(compact: true),
                          const SizedBox(height: 14),
                          Card(
                            child: Padding(
                              padding: const EdgeInsets.all(16),
                              child: Column(
                                crossAxisAlignment: CrossAxisAlignment.stretch,
                                children: [
                                  Text(
                                    context.tr(
                                      'Business Information',
                                      'நிறுவனத் தகவல்கள்',
                                    ),
                                    style: const TextStyle(
                                        fontSize: 15, fontWeight: FontWeight.w800),
                                  ),
                                  const SizedBox(height: 14),
                                  AppTextField(
                                    controller: _businessCtrl,
                                    label: context.tr('Business Name', 'நிறுவனப் பெயர்'),
                                  ),
                                  const SizedBox(height: 14),
                                  AppTextField(
                                    controller: _nameCtrl,
                                    label: context.tr('Owner Full Name', 'உரிமையாளர் பெயர்'),
                                  ),
                                  const SizedBox(height: 14),
                                  AppTextField(
                                    controller: _emailCtrl,
                                    label: context.tr('Email', 'மின்னஞ்சல்'),
                                  ),
                                  const SizedBox(height: 14),
                                  AppTextField(
                                    controller: _cityCtrl,
                                    label: context.tr('City', 'நகரம்'),
                                  ),
                                  const SizedBox(height: 14),
                                  AppTextField(
                                    controller: _addressCtrl,
                                    label: context.tr('Business Address', 'நிறுவன முகவரி'),
                                    maxLines: 2,
                                  ),
                                  const SizedBox(height: 10),
                                  Row(
                                    children: [
                                      Expanded(
                                        child: OutlinedButton.icon(
                                          onPressed: _fetchingGps ? null : _fetchOwnerProfileGps,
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
                                          onPressed: _pickOwnerProfileOnMap,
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
                                  AppTextField(
                                    controller: _descCtrl,
                                    label: context.tr(
                                      'Business Description',
                                      'நிறுவன விவரம்',
                                    ),
                                    maxLines: 3,
                                  ),
                                  const SizedBox(height: 20),
                                  PrimaryButton(
                                    label: context.tr('Save Profile', 'சுயவிவரத்தை சேமி'),
                                    isLoading: _saving,
                                    onPressed: _save,
                                  ),
                                ],
                              ),
                            ),
                          ),
                          const SizedBox(height: 14),
                          OutlinedButton.icon(
                            onPressed: _showChangePasswordDialog,
                            icon: const Icon(Icons.lock_reset_rounded),
                            label: Text(
                              context.tr('Change Password', 'கடவுச்சொல் மாற்று'),
                            ),
                          ),
                          const SizedBox(height: 12),
                          OutlinedButton.icon(
                            onPressed: () async {
                              final ok = await showConfirmDialog(
                                context,
                                title: context.tr('Logout', 'வெளியேறு'),
                                message: context.tr(
                                  'Sign out from this device?',
                                  'இந்தச் சாதனத்திலிருந்து வெளியேறவா?',
                                ),
                                confirmLabel: context.tr('Logout', 'வெளியேறு'),
                              );
                              if (ok) {
                                await ref.read(authProvider.notifier).logout();
                              }
                            },
                            icon: const Icon(Icons.logout_rounded, color: AppColors.error),
                            style: OutlinedButton.styleFrom(
                              foregroundColor: AppColors.error,
                              side: const BorderSide(color: AppColors.error),
                            ),
                            label: Text(context.tr('Logout', 'வெளியேறு')),
                          ),
                          const SizedBox(height: 16),
                        ],
                      ),
                    ),
                  ),
      ),
    );
  }
}

