import { useState } from 'react';
import { View, Text, TextInput, TouchableOpacity, StyleSheet, KeyboardAvoidingView, Platform, ActivityIndicator, ScrollView } from 'react-native';
import { useAuth } from '@/lib/auth';

const PINK = '#FE2C55';

type LoginScreenProps = {
  onAuthenticated: () => void;
};

export function LoginScreen({ onAuthenticated }: LoginScreenProps) {
  const { signInWithPhone, signUpWithPhone } = useAuth();
  const [isRegistering, setIsRegistering] = useState(true);
  const [phoneNumber, setPhoneNumber] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const fullPhone = `+235${phoneNumber.trim()}`;

  const isValidChadPhone = (digits: string): boolean => /^[69]\d{7}$/.test(digits);

  const handleContinue = async () => {
    setError('');
    const digits = phoneNumber.trim().replace(/\D/g, '');

    if (!digits) { setError('يرجى إدخال رقم الهاتف'); return; }
    if (!isValidChadPhone(digits)) { setError('رقم الهاتف يجب أن يبدأ بـ 6 أو 9 ويتكون من 8 أرقام'); return; }
    if (!password.trim() || password.length < 6) { setError('كلمة المرور يجب أن تكون 6 أحرف على الأقل'); return; }
    if (isRegistering && !displayName.trim()) { setError('يرجى إدخال اسم العرض'); return; }

    setLoading(true);
    const result = isRegistering
      ? await signUpWithPhone(fullPhone, displayName.trim(), password)
      : await signInWithPhone(fullPhone, password);
    setLoading(false);

    if (result.error) { setError(result.error); return; }
    onAuthenticated();
  };

  return (
    <KeyboardAvoidingView
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      style={styles.container}
    >
      <ScrollView contentContainerStyle={styles.scroll} bounces={false}>
        <Text style={styles.title}>
          {isRegistering ? 'إنشاء حساب في NoorTok' : 'تسجيل الدخول إلى NoorTok'}
        </Text>

        {error ? (
          <View style={styles.errorBox}>
            <Text style={styles.errorText}>{error}</Text>
          </View>
        ) : null}

        <View style={styles.inputRow}>
          <Text style={styles.prefix}>+235</Text>
          <View style={styles.separator} />
          <TextInput
            style={styles.input}
            value={phoneNumber}
            onChangeText={setPhoneNumber}
            placeholder="6x xxx xxx"
            placeholderTextColor="#b9b9bc"
            keyboardType="phone-pad"
            textAlign="left"
          />
        </View>

        {isRegistering ? (
          <TextInput
            style={styles.inputFull}
            value={displayName}
            onChangeText={setDisplayName}
            placeholder="الاسم المعروض"
            placeholderTextColor="#b9b9bc"
            textAlign="right"
          />
        ) : null}

        <TextInput
          style={styles.inputFull}
          value={password}
          onChangeText={setPassword}
          placeholder="كلمة المرور (6 أحرف على الأقل)"
          placeholderTextColor="#b9b9bc"
          secureTextEntry
          textAlign="right"
        />

        <TouchableOpacity
          style={[styles.button, loading && styles.buttonDisabled]}
          onPress={handleContinue}
          disabled={loading}
          activeOpacity={0.92}
        >
          {loading ? (
            <ActivityIndicator color="#fff" size="small" />
          ) : (
            <Text style={styles.buttonText}>متابعة</Text>
          )}
        </TouchableOpacity>

        <View style={styles.dividerRow}>
          <View style={styles.divider} />
          <Text style={styles.dividerText}>أو</Text>
          <View style={styles.divider} />
        </View>

        <View style={styles.disabledOption}>
          <Text style={styles.disabledText}>البريد الإلكتروني — قريباً</Text>
        </View>

        <Text style={styles.terms}>
          بالمتابعة من تشاد، أنت توافق على شروط الاستخدام وسياسة الخصوصية.
        </Text>

        <View style={styles.footer}>
          <TouchableOpacity
            onPress={() => { setIsRegistering(!isRegistering); setError(''); }}
          >
            <Text style={styles.footerText}>
              {isRegistering ? 'لديك حساب بالفعل؟ ' : 'ليس لديك حساب؟ '}
              <Text style={{ color: PINK }}>
                {isRegistering ? 'تسجيل الدخول' : 'إنشاء حساب'}
              </Text>
            </Text>
          </TouchableOpacity>
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#fff' },
  scroll: { paddingHorizontal: 24, paddingTop: 80, paddingBottom: 40 },
  title: {
    fontSize: 36,
    fontWeight: '900',
    color: '#161616',
    textAlign: 'center',
    lineHeight: 44,
    letterSpacing: -1,
  },
  errorBox: {
    marginTop: 20,
    backgroundColor: '#fef2f2',
    borderWidth: 1,
    borderColor: '#fecaca',
    borderRadius: 12,
    paddingHorizontal: 16,
    paddingVertical: 12,
  },
  errorText: { color: '#dc2626', fontSize: 14, fontWeight: '700', textAlign: 'right' },
  inputRow: {
    flexDirection: 'row',
    alignItems: 'center',
    height: 70,
    backgroundColor: '#F1F1F2',
    borderRadius: 15,
    paddingHorizontal: 20,
    marginTop: 40,
  },
  prefix: { fontSize: 19, fontWeight: '800', color: '#161616' },
  separator: { width: 1, height: 28, backgroundColor: '#bdbdbf', marginHorizontal: 12 },
  input: { flex: 1, fontSize: 19, fontWeight: '700', color: '#161616' },
  inputFull: {
    height: 62,
    backgroundColor: '#F1F1F2',
    borderRadius: 15,
    paddingHorizontal: 24,
    fontSize: 17,
    fontWeight: '700',
    color: '#161616',
    marginTop: 16,
    writingDirection: 'rtl',
  },
  button: {
    height: 70,
    borderRadius: 35,
    backgroundColor: PINK,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 24,
  },
  buttonDisabled: { opacity: 0.5 },
  buttonText: { color: '#fff', fontSize: 22, fontWeight: '900' },
  dividerRow: { flexDirection: 'row', alignItems: 'center', marginVertical: 32 },
  divider: { flex: 1, height: 1, backgroundColor: '#d8d8d8' },
  dividerText: { color: '#707070', fontSize: 16, fontWeight: '700', marginHorizontal: 16 },
  disabledOption: {
    height: 62,
    backgroundColor: '#F8F8F8',
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
    opacity: 0.5,
  },
  disabledText: { color: '#161616', fontSize: 17, fontWeight: '800' },
  terms: {
    color: '#858585',
    fontSize: 14,
    fontWeight: '600',
    textAlign: 'center',
    lineHeight: 20,
    marginTop: 32,
    writingDirection: 'rtl',
  },
  footer: {
    borderTopWidth: 1,
    borderTopColor: '#f2f2f2',
    backgroundColor: '#fafafa',
    marginHorizontal: -24,
    paddingHorizontal: 24,
    paddingVertical: 24,
    alignItems: 'center',
    marginTop: 24,
  },
  footerText: { fontSize: 18, fontWeight: '800', color: '#858585', writingDirection: 'rtl' },
});
