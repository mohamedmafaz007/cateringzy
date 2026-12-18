import 'package:country_picker/country_picker.dart';
import 'package:flutter/material.dart';
import '../constants/app_constants.dart';
import '../utils/validators.dart';

class InternationalPhoneField extends StatefulWidget {
  final TextEditingController controller;
  final String label;
  final String? hint;
  final String initialCountryCode;
  final ValueChanged<String>? onCountryChanged;
  final ValueChanged<String>? onChanged;
  final String? Function(String? value, String countryCode)? validator;
  final bool enabled;

  const InternationalPhoneField({
    super.key,
    required this.controller,
    required this.label,
    this.hint,
    this.initialCountryCode = 'IN',
    this.onCountryChanged,
    this.onChanged,
    this.validator,
    this.enabled = true,
  });

  @override
  State<InternationalPhoneField> createState() =>
      _InternationalPhoneFieldState();
}

class _InternationalPhoneFieldState extends State<InternationalPhoneField> {
  late Country _selectedCountry;

  @override
  void initState() {
    super.initState();
    _selectedCountry =
        CountryParser.tryParseCountryCode(widget.initialCountryCode) ??
            Country.worldWide;
    if (_selectedCountry == Country.worldWide) {
      _selectedCountry = CountryParser.parseCountryCode('IN');
    }
  }

  void _openCountryPicker() {
    if (!widget.enabled) return;
    showCountryPicker(
      context: context,
      showPhoneCode: true,
      favorite: const ['IN', 'AE', 'SG', 'MY', 'US', 'GB'],
      countryListTheme: CountryListThemeData(
        borderRadius: const BorderRadius.vertical(top: Radius.circular(20)),
        inputDecoration: InputDecoration(
          labelText: 'Search country or dial code',
          prefixIcon: const Icon(Icons.search_rounded),
          border: OutlineInputBorder(borderRadius: BorderRadius.circular(14)),
        ),
      ),
      onSelect: (country) {
        setState(() => _selectedCountry = country);
        widget.onCountryChanged?.call(country.countryCode);
      },
    );
  }

  @override
  Widget build(BuildContext context) {
    return TextFormField(
      controller: widget.controller,
      enabled: widget.enabled,
      keyboardType: TextInputType.phone,
      validator: (value) {
        if (widget.validator != null) {
          return widget.validator!(value, _selectedCountry.countryCode);
        }
        return AppValidators.mobileTr(
          context,
          value,
          isoCountryCode: _selectedCountry.countryCode,
        );
      },
      onChanged: widget.onChanged,
      decoration: InputDecoration(
        labelText: widget.label,
        hintText: widget.hint ?? '9876543210',
        prefixIcon: InkWell(
          onTap: _openCountryPicker,
          borderRadius: BorderRadius.circular(12),
          child: Padding(
            padding: const EdgeInsets.symmetric(horizontal: 10),
            child: Row(
              mainAxisSize: MainAxisSize.min,
              children: [
                Text(
                  _selectedCountry.flagEmoji,
                  style: const TextStyle(fontSize: 18),
                ),
                const SizedBox(width: 4),
                Text(
                  '+${_selectedCountry.phoneCode}',
                  style: const TextStyle(
                    fontWeight: FontWeight.w700,
                    color: AppColors.textDark,
                    fontSize: 14,
                  ),
                ),
                const Icon(
                  Icons.arrow_drop_down_rounded,
                  size: 18,
                  color: AppColors.textMuted,
                ),
              ],
            ),
          ),
        ),
      ),
    );
  }
}

