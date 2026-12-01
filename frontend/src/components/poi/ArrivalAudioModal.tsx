import { Ionicons } from '@expo/vector-icons';
import { Image, Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import { fontFamily } from '@/constants/theme';
import { AudioQueue, useAudioQueueStatus } from '@/features/audio';
import type { Poi } from '@/types/content';

const ACCENT = '#FF8316';
const illustration = require('@/../assets/images/rocket.png');

type ArrivalAudioModalProps = {
  visible: boolean;
  poi: Poi;
  onClose: () => void;
};

/** Audio kedatangan berbunyi otomatis, jadi tombol stop harus langsung terlihat. */
export function ArrivalAudioModal({ visible, poi, onClose }: ArrivalAudioModalProps) {
  const queue = useAudioQueueStatus();
  const audioActive = queue.isPlaying || queue.hasPending;

  const handleListen = () => {
    void AudioQueue.enqueue({
      id: `narration-${poi.id}-${Date.now()}`,
      type: 'narration',
      title: poi.name,
      priority: 'high',
      poi,
    });
  };

  const handleStop = () => {
    void AudioQueue.stop();
  };

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <View style={styles.backdrop}>
        <View style={styles.card}>
          <Image source={illustration} style={styles.illustration} resizeMode="contain" />

          <Pressable
            style={styles.closeBtn}
            onPress={onClose}
            hitSlop={8}
            accessibilityRole="button"
            accessibilityLabel="Tutup"
          >
            <Ionicons name="close" size={22} color="#FFFFFF" />
          </Pressable>

          <View style={styles.textCol}>
            <Text style={styles.subtitle}>Kamu sampai di:</Text>
            <Text style={styles.title} numberOfLines={2}>
              {poi.name}
            </Text>
            <Text style={styles.status}>
              {audioActive ? 'Cerita kulinernya sedang diputar.' : 'Mau dengar cerita kulinernya?'}
            </Text>
          </View>

          <Pressable
            style={styles.actionPill}
            onPress={audioActive ? handleStop : handleListen}
            accessibilityRole="button"
            accessibilityLabel={audioActive ? 'Hentikan audio' : 'Dengarkan ceritanya'}
          >
            <View style={styles.iconCircle}>
              <Ionicons
                name={audioActive ? 'stop' : 'play'}
                size={14}
                color="#FFFFFF"
                style={audioActive ? undefined : styles.playIconNudge}
              />
            </View>
            <Text style={styles.actionPillText}>
              {audioActive ? 'Hentikan Audio' : 'Dengarkan ceritanya!'}
            </Text>
          </Pressable>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.44)',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 24,
  },
  card: {
    width: '100%',
    maxWidth: 360,
    backgroundColor: ACCENT,
    borderRadius: 24,
    paddingVertical: 20,
    paddingHorizontal: 20,
    gap: 16,
    overflow: 'hidden',
    elevation: 8,
    shadowColor: '#000000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.15,
    shadowRadius: 10,
  },
  illustration: {
    position: 'absolute',
    right: -12,
    bottom: -8,
    width: 128,
    height: 128,
    opacity: 0.95,
  },
  closeBtn: {
    position: 'absolute',
    top: 14,
    right: 14,
    width: 28,
    height: 28,
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 2,
  },
  textCol: {
    maxWidth: '72%',
    gap: 2,
  },
  subtitle: {
    fontFamily: fontFamily.regular,
    fontSize: 14,
    lineHeight: 20,
    color: '#FFFFFF',
  },
  title: {
    fontFamily: fontFamily.semibold,
    fontSize: 20,
    lineHeight: 26,
    color: '#FFFFFF',
  },
  status: {
    fontFamily: fontFamily.regular,
    fontSize: 13,
    lineHeight: 18,
    color: '#FFFFFF',
    marginTop: 4,
  },
  actionPill: {
    alignSelf: 'flex-start',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    minHeight: 44,
    backgroundColor: '#FFFFFF',
    borderRadius: 22,
    paddingVertical: 8,
    paddingHorizontal: 16,
  },
  iconCircle: {
    width: 26,
    height: 26,
    borderRadius: 13,
    backgroundColor: ACCENT,
    alignItems: 'center',
    justifyContent: 'center',
  },
  playIconNudge: {
    marginLeft: 2,
  },
  actionPillText: {
    fontFamily: fontFamily.medium,
    fontSize: 14,
    lineHeight: 20,
    color: ACCENT,
  },
});
