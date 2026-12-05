// Konfirmasi hapus akun dengan kata sandi (DELETE /v1/auth/me). Gaya mengikuti AppDialog.
import React, { useState } from 'react';
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { fontFamily } from '@/constants/theme';
import { AuthError, AuthService } from '@/features/auth';

type Props = {
  visible: boolean;
  onClose: () => void;
  /** Dipanggil setelah akun terhapus di server dan sesi lokal dibersihkan. */
  onDeleted: () => void;
};

export function DeleteAccountModal({ visible, onClose, onDeleted }: Props) {
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const close = () => {
    if (loading) return;
    setPassword('');
    setError(null);
    onClose();
  };

  const handleDelete = async () => {
    if (!password) {
      setError('Masukkan kata sandi untuk melanjutkan.');
      return;
    }
    setLoading(true);
    setError(null);
    try {
      await AuthService.deleteAccount(password);
      setPassword('');
      onDeleted();
    } catch (e) {
      setError(e instanceof AuthError ? e.message : 'Gagal menghapus akun. Silakan coba lagi.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={close}>
      <KeyboardAvoidingView
        style={styles.backdrop}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <View style={styles.card}>
          <Pressable style={styles.closeBtn} onPress={close} hitSlop={8}>
            <Ionicons name="close" size={20} color="rgba(255,255,255,0.8)" />
          </Pressable>

          <View style={styles.iconContainer}>
            <Ionicons name="warning" size={36} color="#FFFFFF" />
          </View>

          <Text style={styles.title}>Hapus Akun</Text>
          <Text style={styles.message}>
            Akun, ulasan, dan stempel paspormu akan dihapus permanen. Masukkan kata sandi untuk
            konfirmasi.
          </Text>

          <View style={styles.inputBox}>
            <TextInput
              style={styles.textInput}
              placeholder="Kata sandi"
              placeholderTextColor="#A6A6A6"
              secureTextEntry={!showPassword}
              autoCapitalize="none"
              value={password}
              onChangeText={(t) => {
                setPassword(t);
                setError(null);
              }}
              editable={!loading}
              accessibilityLabel="Kata sandi"
            />
            <Pressable
              onPress={() => setShowPassword((p) => !p)}
              hitSlop={8}
              accessibilityRole="button"
              accessibilityLabel={showPassword ? 'Sembunyikan kata sandi' : 'Tampilkan kata sandi'}
            >
              <Ionicons name={showPassword ? 'eye-outline' : 'eye-off-outline'} size={20} color="#6C7278" />
            </Pressable>
          </View>
          {error ? <Text style={styles.error}>{error}</Text> : null}

          <View style={styles.buttonRow}>
            <Pressable style={[styles.button, styles.buttonCancel]} onPress={close} disabled={loading}>
              <Text style={[styles.buttonText, styles.buttonTextCancel]}>Batal</Text>
            </Pressable>
            <Pressable
              style={[styles.button, styles.buttonDestructive, loading && styles.buttonDisabled]}
              onPress={handleDelete}
              disabled={loading}
            >
              {loading ? (
                <ActivityIndicator size="small" color="#D32F2F" />
              ) : (
                <Text style={[styles.buttonText, styles.buttonTextDestructive]}>Hapus Akun</Text>
              )}
            </Pressable>
          </View>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.55)',
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 32,
  },
  card: {
    width: '100%',
    maxWidth: 320,
    backgroundColor: '#FF8316',
    borderRadius: 28,
    paddingTop: 24,
    paddingBottom: 20,
    paddingHorizontal: 22,
    alignItems: 'center',
    shadowColor: '#000000',
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.25,
    shadowRadius: 16,
    elevation: 10,
  },
  closeBtn: { position: 'absolute', top: 14, right: 14, padding: 4, zIndex: 10 },
  iconContainer: {
    width: 60,
    height: 60,
    borderRadius: 30,
    backgroundColor: 'rgba(255, 255, 255, 0.2)',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 12,
  },
  title: {
    fontFamily: fontFamily.semibold,
    fontSize: 18,
    lineHeight: 24,
    color: '#FFFFFF',
    textAlign: 'center',
    marginBottom: 6,
  },
  message: {
    fontFamily: fontFamily.regular,
    fontSize: 14,
    lineHeight: 20,
    color: '#FFFFFF',
    textAlign: 'center',
    marginBottom: 14,
  },
  inputBox: {
    width: '100%',
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#FFFFFF',
    borderRadius: 14,
    paddingHorizontal: 14,
    height: 46,
    gap: 8,
  },
  textInput: {
    flex: 1,
    height: '100%',
    fontFamily: fontFamily.regular,
    fontSize: 15,
    color: '#1A1C1E',
    paddingVertical: 0,
    includeFontPadding: false,
  },
  error: {
    alignSelf: 'stretch',
    fontFamily: fontFamily.medium,
    fontSize: 13,
    lineHeight: 18,
    color: '#FFFFFF',
    marginTop: 8,
  },
  buttonRow: { flexDirection: 'row', width: '100%', gap: 10, marginTop: 18 },
  button: {
    flex: 1,
    minHeight: 38,
    paddingVertical: 9,
    paddingHorizontal: 12,
    borderRadius: 24,
    alignItems: 'center',
    justifyContent: 'center',
  },
  buttonCancel: {
    backgroundColor: 'rgba(255, 255, 255, 0.22)',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.4)',
  },
  buttonDestructive: { backgroundColor: '#FFFFFF' },
  buttonDisabled: { opacity: 0.7 },
  buttonText: {
    fontFamily: fontFamily.semibold,
    fontSize: 14,
    lineHeight: 20,
    includeFontPadding: false,
  },
  buttonTextCancel: { color: '#FFFFFF' },
  buttonTextDestructive: { color: '#D32F2F' },
});
