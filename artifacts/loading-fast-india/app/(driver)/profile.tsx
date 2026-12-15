import { Feather } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import * as ImagePicker from 'expo-image-picker';
import { router } from 'expo-router';
import * as Updates from 'expo-updates';
import React, { useState } from 'react';
import { ActivityIndicator, Alert, Image, Linking, Platform, ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { updateDoc, doc } from 'firebase/firestore';
import { db } from '@/lib/firebase';
import { uploadPhotoToStorage } from '@/lib/uploadPhoto';
import { useApp } from '@/context/AppContext';
import { useColors } from '@/hooks/useColors';
import ComplaintModal from '@/components/ComplaintModal';
import AppRatingModal from '@/components/AppRatingModal';
import PrivacyPolicyModal from '@/components/PrivacyPolicyModal';
import AdminQuickModal from '@/components/AdminQuickModal';
import { maskAadhaar, getInitials } from '@/lib/utils';
import { COMMISSION_UPI, APP_NAME } from '@/lib/types';

export default function DriverProfileScreen() {
  const colors = useColors();
  const insets = useSafeAreaInsets();
  const { user, currentDriver, getDriverTrips, getDriverVehicles, logout, getAverageRating, getUserRatings, hasRatedApp, getAppAvgRating, appRatings } = useApp();
  const [showComplaint, setShowComplaint] = useState(false);
  const [showAppRating, setShowAppRating] = useState(false);
  const [showPrivacyPolicy, setShowPrivacyPolicy] = useState(false);
  const [showAdmin, setShowAdmin] = useState(false);
  const [uploadingPhoto, setUploadingPhoto] = useState<string | null>(null);
  const [kycPhotos, setKycPhotos] = useState({
    aadhaarPhoto: currentDriver?.aadhaarPhoto || '',
    licensePhoto: currentDriver?.licensePhoto || '',
    rcBookPhoto: currentDriver?.rcBookPhoto || '',
    selfiePhoto: currentDriver?.selfiePhoto || '',
  });

  const MAX_BASE64_CHARS = 180000; // ~135 KB per photo so 4 photos stay well under Firestore's 1 MB limit

const pickKycPhoto = async (key: keyof typeof kycPhotos, source: 'camera' | 'gallery') => {
  try {
    let result: ImagePicker.ImagePickerResult;

    if (source === 'camera') {
      const perm = await ImagePicker.requestCameraPermissionsAsync();
      if (!perm.granted) {
        Alert.alert('Camera Permission', 'Camera access नहीं मिला। Gallery से फ़ोटो चुन सकते हैं।', [
          { text: '🖼️ Gallery खोलें', onPress: () => pickKycPhoto(key, 'gallery') },
          { text: 'Cancel', style: 'cancel' },
        ]);
        return;
      }
      result = await ImagePicker.launchCameraAsync({
        quality: 0.25,
        base64: true,
        allowsEditing: false,
      });
    } else {
      const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (!perm.granted) {
        Alert.alert('Gallery Permission', 'Gallery access नहीं मिला। कृपया परमिशन दें।');
        return;
      }
      result = await ImagePicker.launchImageLibraryAsync({
        quality: 0.25,
        base64: true,
        allowsEditing: false,
      });
    }

    if (result.canceled || !result.assets?.[0]) return;

    const asset = result.assets[0];
    const uri = asset.uri;
    const base64DataUrl =
      asset.base64 && asset.base64.length <= MAX_BASE64_CHARS
        ? `data:image/jpeg;base64,${asset.base64}`
        : null;

    setUploadingPhoto(key);

    const driverId = currentDriver?.id || user?.id;

    try {
      const storagePath = `drivers/${driverId || 'temp'}/${key}.jpg`;
      const url = await uploadPhotoToStorage(uri, storagePath);

      setKycPhotos((prev) => ({ ...prev, [key]: url }));
      if (driverId) {
        await updateDoc(doc(db, 'drivers', driverId), { [key]: url });
      }
      Alert.alert('✅ Photo Uploaded!', 'KYC document cloud पर update हो गया है।');
    } catch (_storageErr) {
      // Without Firebase Blaze Storage, save compact base64 (if small enough) or local URI
      const fallbackValue = base64DataUrl || uri;
      setKycPhotos((prev) => ({ ...prev, [key]: fallbackValue }));

      if (driverId && base64DataUrl) {
        await updateDoc(doc(db, 'drivers', driverId), { [key]: base64DataUrl });
        Alert.alert(
          '✅ Photo Saved',
          'Storage upgrade के बिना फ़ोटो रिकॉर्ड में सेव हो गई है।'
        );
      } else if (driverId && !base64DataUrl) {
        Alert.alert(
          '⚠️ फ़ोटो का साइज़ बड़ा है',
          'फ़ोटो स्क्रीन पर दिख रही है, लेकिन Firestore में सेव करने के लिए कृपया और पास या साफ़ फ़ोटो लें।'
        );
      } else {
        Alert.alert('⚠️ Saved on Device', 'फ़ोटो अभी डिवाइस पर सेव हुई है।');
      }
    } finally {
      setUploadingPhoto(null);
    }
  } catch (_err) {
    Alert.alert('त्रुटि', 'Photo नहीं मिली। फिर try करें।');
    setUploadingPhoto(null);
  }
};


  const showKycPicker = (key: keyof typeof kycPhotos, label: string) => {
    Alert.alert(`📄 ${label}`, 'Photo कैसे लें?', [
      { text: '📷 Camera से', onPress: () => pickKycPhoto(key, 'camera') },
      { text: '🖼️ Gallery से', onPress: () => pickKycPhoto(key, 'gallery') },
      { text: 'Cancel', style: 'cancel' },
    ]);
  };

  const myTrips = user ? getDriverTrips(user.id) : [];
  const myVehicles = user ? getDriverVehicles(user.id) : [];
  const completedTrips = myTrips.filter((t) => t.status === 'completed').length;
  const avgRating = user ? getAverageRating(user.id) : 0;
  const myRatings = user ? getUserRatings(user.id) : [];

  const handleLogout = () => {
    Alert.alert('लॉगआउट', 'क्या आप लॉगआउट करना चाहते हैं?', [
      { text: 'नहीं', style: 'cancel' },
      { text: 'हाँ', style: 'destructive', onPress: () => { logout().then(() => router.replace('/')).catch(() => router.replace('/')); } },
    ]);
  };

  const handleCheckUpdate = async () => {
    try {
      Alert.alert('अपडेट', 'नया अपडेट चेक हो रहा है...');
      const result = await Updates.checkForUpdateAsync();
      if (result.isAvailable) {
        Alert.alert('नया अपडेट मिला! 🎉', 'अपडेट डाउनलोड हो रहा है, app अभी restart होगी।', [], { cancelable: false });
        await Updates.fetchUpdateAsync();
        await Updates.reloadAsync();
      } else {
        Alert.alert('✅ App अप-टू-डेट है', 'कोई नया अपडेट नहीं है।');
      }
    } catch {
      Alert.alert('Update Check', 'अपडेट चेक नहीं हो सका। Internet connection चेक करें।');
    }
  };

  const top = insets.top + (Platform.OS === 'web' ? 67 : 0);
  if (!currentDriver && !user) return null;
  const driver = currentDriver;

  return (
    <View style={[styles.container, { backgroundColor: colors.background }]}>
      <LinearGradient colors={[colors.primary, colors.navy]} style={[styles.header, { paddingTop: top }]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }}>
        <View style={styles.avatarRow}>
          <View style={[styles.avatar, { backgroundColor: 'rgba(255,255,255,0.3)' }]}>
            <Text style={styles.avatarText}>{getInitials(user?.name || 'D')}</Text>
          </View>
          <View style={{ flex: 1 }}>
            <Text style={styles.name}>{driver?.name || user?.name}</Text>
            <Text style={styles.role}>ड्राइवर</Text>
            {driver && !driver.isVerified && (
              <View style={styles.verifyBadge}>
                <Feather name="clock" size={12} color={colors.warning} />
                <Text style={[styles.verifyText, { color: colors.warning }]}>Verification Pending</Text>
              </View>
            )}
          </View>
        </View>

        <View style={styles.statsRow}>
          <StatItem label="गाड़ियां" value={String(myVehicles.length)} />
          <StatItem label="कुल ट्रिप" value={String(myTrips.length)} />
          <StatItem label="पूर्ण" value={String(completedTrips)} />
          <StatItem label="Rating" value={avgRating > 0 ? `${avgRating.toFixed(1)}⭐` : 'नई'} />
        </View>
      </LinearGradient>

      <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={[styles.body, { paddingBottom: 100 }]}>
        {driver && (
          <View style={[styles.section, { backgroundColor: colors.card, borderColor: colors.border }]}>
            <Text style={[styles.sectionTitle, { color: colors.secondary }]}>व्यक्तिगत जानकारी</Text>
            <InfoRow icon="phone" label="मोबाइल" value={driver.phone} />
            <InfoRow icon="mail" label="Email" value={driver.email ?? '—'} />
            <InfoRow icon="map-pin" label="शहर" value={`${driver.city}, ${driver.state}`} />
            <InfoRow icon="shield" label="Aadhaar" value={maskAadhaar(driver.aadhaarNumber)} />
            <InfoRow icon="credit-card" label="License" value={driver.licenseNumber} />
            <InfoRow icon="bell" label="Notification Range" value={`${driver.notificationRadius} km`} />
          </View>
        )}

        {/* KYC Documents Section */}
        <View style={[styles.section, { backgroundColor: colors.card, borderColor: colors.border }]}>
          <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 10 }}>
            <Text style={[styles.sectionTitle, { color: colors.secondary, marginBottom: 0 }]}>KYC दस्तावेज़</Text>
            <View style={{ backgroundColor: '#FEF3C7', borderRadius: 8, paddingHorizontal: 8, paddingVertical: 4 }}>
              <Text style={{ fontSize: 11, color: '#92400E', fontFamily: 'Inter_600SemiBold' }}>📷 Update करें</Text>
            </View>
          </View>

          <View style={{ backgroundColor: '#EFF6FF', borderRadius: 10, padding: 10, marginBottom: 14, flexDirection: 'row', gap: 8, alignItems: 'flex-start' }}>
            <Feather name="info" size={14} color="#1D4ED8" />
            <Text style={{ flex: 1, fontSize: 12, color: '#1D4ED8', fontFamily: 'Inter_400Regular', lineHeight: 18 }}>
              Photo tap करें — Camera या Gallery से update करें। Admin को re-verification के लिए notify किया जाएगा।
            </Text>
          </View>

          {[
            { key: 'aadhaarPhoto' as const, label: 'आधार कार्ड', icon: 'shield' },
            { key: 'rcBookPhoto' as const, label: 'RC Book', icon: 'truck' },
            { key: 'licensePhoto' as const, label: 'ड्राइविंग लाइसेंस', icon: 'credit-card' },
            { key: 'selfiePhoto' as const, label: 'Selfie (Face KYC)', icon: 'user' },
          ].map(({ key, label, icon }) => (
            <View key={key} style={{ marginBottom: 14 }}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 6 }}>
                <Feather name={icon as any} size={13} color={colors.primary} />
                <Text style={{ fontSize: 13, fontFamily: 'Inter_600SemiBold', color: colors.foreground }}>{label}</Text>
              </View>
              <TouchableOpacity
                onPress={() => showKycPicker(key, label)}
                activeOpacity={0.8}
                style={{
                  borderWidth: 1.5,
                  borderRadius: 12,
                  borderStyle: kycPhotos[key] ? 'solid' : 'dashed',
                  borderColor: kycPhotos[key] ? colors.success : colors.border,
                  overflow: 'hidden',
                  height: key === 'selfiePhoto' ? 160 : 130,
                  backgroundColor: kycPhotos[key] ? 'transparent' : colors.background,
                  alignItems: 'center',
                  justifyContent: 'center',
                }}
              >
                {uploadingPhoto === key ? (
                  <View style={{ alignItems: 'center', gap: 8 }}>
                    <ActivityIndicator color={colors.primary} size="large" />
                    <Text style={{ fontSize: 12, color: colors.mutedForeground, fontFamily: 'Inter_400Regular' }}>Upload हो रहा है...</Text>
                  </View>
                ) : kycPhotos[key] ? (
                  <>
                    <Image source={{ uri: kycPhotos[key] }} style={{ width: '100%', height: '100%' }} resizeMode="cover" />
                    <View style={{ position: 'absolute', bottom: 0, right: 0, backgroundColor: 'rgba(0,0,0,0.65)', flexDirection: 'row', gap: 4, paddingHorizontal: 10, paddingVertical: 7, borderTopLeftRadius: 10, alignItems: 'center' }}>
                      <Feather name="camera" size={13} color="#fff" />
                      <Text style={{ color: '#fff', fontSize: 12, fontFamily: 'Inter_600SemiBold' }}>बदलें</Text>
                    </View>
                  </>
                ) : (
                  <View style={{ alignItems: 'center', gap: 6 }}>
                    <Feather name="upload" size={24} color={colors.mutedForeground} />
                    <Text style={{ fontSize: 14, fontFamily: 'Inter_600SemiBold', color: colors.mutedForeground }}>📷 Camera  •  🖼️ Gallery</Text>
                    <Text style={{ fontSize: 12, fontFamily: 'Inter_400Regular', color: colors.mutedForeground }}>Tap करके photo चुनें</Text>
                  </View>
                )}
              </TouchableOpacity>
              {kycPhotos[key] ? (
                <Text style={{ fontSize: 11, color: colors.success, fontFamily: 'Inter_500Medium', marginTop: 4 }}>✓ Photo uploaded</Text>
              ) : null}
            </View>
          ))}
        </View>

        <View style={[styles.section, { backgroundColor: colors.card, borderColor: colors.border }]}>
          <Text style={[styles.sectionTitle, { color: colors.secondary }]}>मेरी रेटिंग</Text>
          <View style={styles.ratingOverview}>
            <View style={styles.ratingBig}>
              <Text style={[styles.ratingNumber, { color: colors.foreground }]}>
                {avgRating > 0 ? avgRating.toFixed(1) : '—'}
              </Text>
              <Text style={styles.ratingStars}>
                {avgRating > 0 ? '⭐'.repeat(Math.round(avgRating)) : '⭐⭐⭐⭐⭐'}
              </Text>
              <Text style={[styles.ratingCount, { color: colors.mutedForeground }]}>
                {myRatings.length} रेटिंग{myRatings.length !== 1 ? 'ें' : ''}
              </Text>
            </View>
            <View style={styles.ratingBars}>
              {[5, 4, 3, 2, 1].map((s) => {
                const cnt = myRatings.filter((r) => r.stars === s).length;
                const pct = myRatings.length > 0 ? (cnt / myRatings.length) * 100 : 0;
                return (
                  <View key={s} style={styles.barRow}>
                    <Text style={[styles.barLabel, { color: colors.mutedForeground }]}>{s}⭐</Text>
                    <View style={[styles.barTrack, { backgroundColor: colors.muted }]}>
                      <View style={[styles.barFill, { width: `${pct}%` as any, backgroundColor: '#f59e0b' }]} />
                    </View>
                    <Text style={[styles.barCount, { color: colors.mutedForeground }]}>{cnt}</Text>
                  </View>
                );
              })}
            </View>
          </View>
          {myRatings.slice(-3).reverse().map((r) => (
            <View key={r.id} style={[styles.reviewItem, { borderTopColor: colors.border }]}>
              <View style={styles.reviewHeader}>
                <Text style={[styles.reviewFrom, { color: colors.foreground }]}>
                  🏪 {r.fromName}
                </Text>
                <Text style={styles.reviewStars}>{'⭐'.repeat(r.stars)}</Text>
              </View>
              {r.comment ? <Text style={[styles.reviewComment, { color: colors.mutedForeground }]}>{r.comment}</Text> : null}
            </View>
          ))}
        </View>

        <View style={[styles.section, { backgroundColor: colors.card, borderColor: colors.border }]}>
          <Text style={[styles.sectionTitle, { color: colors.secondary }]}>Commission Info</Text>
          <InfoRow icon="percent" label="Commission" value="2% per trip" />
          <InfoRow icon="credit-card" label="Payment" value="Loading Fast India" />
          <Text style={[styles.commNote, { color: colors.mutedForeground }]}>
            Trip confirm होने के बाद 2% commission भेजें
          </Text>
        </View>

        <TouchableOpacity
          style={[styles.section, { backgroundColor: '#0A254008', borderColor: '#0A254030', flexDirection: 'row', alignItems: 'center' }]}
          onPress={() => setShowPrivacyPolicy(true)}
          activeOpacity={0.7}
        >
          <View style={{ width: 38, height: 38, borderRadius: 10, backgroundColor: '#0A254018', justifyContent: 'center', alignItems: 'center', marginRight: 12 }}>
            <Feather name="shield" size={18} color="#0A2540" />
          </View>
          <View style={{ flex: 1 }}>
            <Text style={[styles.sectionTitle, { color: '#0A2540', marginBottom: 2 }]}>गोपनीयता नीति देखें</Text>
            <Text style={{ fontSize: 12, color: colors.mutedForeground, fontFamily: 'Inter_400Regular' }}>
              Fraud नियम • IPC धाराएं • आपके अधिकार
            </Text>
          </View>
          <Feather name="chevron-right" size={18} color="#0A2540" />
        </TouchableOpacity>

        <TouchableOpacity
          style={[styles.appRateBtn, {
            backgroundColor: (user && hasRatedApp(user.id)) ? '#f59e0b15' : colors.navy + '12',
            borderColor: (user && hasRatedApp(user.id)) ? '#f59e0b' : colors.navy,
          }]}
          onPress={() => setShowAppRating(true)}
        >
          <Text style={styles.appRateEmoji}>⭐</Text>
          <View style={{ flex: 1 }}>
            <Text style={[styles.appRateBtnTitle, { color: (user && hasRatedApp(user.id)) ? '#f59e0b' : colors.navy }]}>
              {(user && hasRatedApp(user.id)) ? 'App रेटिंग दी ✓' : 'Loading Fast India को Rate करें'}
            </Text>
            <Text style={[styles.appRateBtnSub, { color: colors.mutedForeground }]}>
              {getAppAvgRating() > 0 ? `${getAppAvgRating().toFixed(1)}⭐ • ${appRatings.length} रेटिंग` : 'आपकी रेटिंग जरूरी है'}
            </Text>
          </View>
          <Feather name="chevron-right" size={18} color={colors.mutedForeground} />
        </TouchableOpacity>

        {/* Customer Care */}
        <View style={[styles.careCard, { backgroundColor: '#E3F2FD', borderColor: '#1565C0' }]}>
          <View style={styles.careHeader}>
            <Feather name="headphones" size={18} color="#1565C0" />
            <View style={{ flex: 1 }}>
              <Text style={[styles.careTitle, { color: '#0D47A1' }]}>Loading Fast India — Customer Care</Text>
              <Text style={[styles.careSub, { color: '#1565C0' }]}>कोई भी समस्या हो तो call करें</Text>
            </View>
          </View>
          <TouchableOpacity style={[styles.careNumBtn, { backgroundColor: '#1565C0' }]} onPress={() => Linking.openURL('tel:8401023589')}>
            <Feather name="phone" size={15} color="#fff" />
            <Text style={styles.careNumText}>8401023589</Text>
          </TouchableOpacity>
          <TouchableOpacity style={[styles.careNumBtn, { backgroundColor: '#1565C0' }]} onPress={() => Linking.openURL('tel:9227016371')}>
            <Feather name="phone" size={15} color="#fff" />
            <Text style={styles.careNumText}>9227016371</Text>
          </TouchableOpacity>
          <Text style={[styles.careTiming, { color: '#1565C0' }]}>सोमवार–शनिवार • सुबह 9 बजे – रात 8 बजे</Text>
        </View>

        <TouchableOpacity
          style={[styles.complaintBtn, { borderColor: colors.warning }]}
          onPress={() => setShowComplaint(true)}
        >
          <Feather name="alert-triangle" size={18} color={colors.warning} />
          <Text style={[styles.complaintBtnText, { color: colors.warning }]}>शिकायत दर्ज करें</Text>
        </TouchableOpacity>

        <TouchableOpacity style={[styles.updateBtn, { borderColor: colors.primary, backgroundColor: colors.primary + '10' }]} onPress={handleCheckUpdate}>
          <Feather name="download-cloud" size={18} color={colors.primary} />
          <Text style={[styles.updateBtnText, { color: colors.primary }]}>अपडेट चेक करें</Text>
        </TouchableOpacity>

        <TouchableOpacity
          style={[styles.adminBtn, { backgroundColor: '#1a1a2e' }]}
          onPress={() => setShowAdmin(true)}
        >
          <Feather name="shield" size={16} color="#fff" />
          <Text style={styles.adminBtnText}>Admin Panel</Text>
        </TouchableOpacity>

        <TouchableOpacity style={[styles.logoutBtn, { borderColor: colors.destructive }]} onPress={handleLogout}>
          <Feather name="log-out" size={18} color={colors.destructive} />
          <Text style={[styles.logoutText, { color: colors.destructive }]}>लॉगआउट</Text>
        </TouchableOpacity>
      </ScrollView>

      <ComplaintModal visible={showComplaint} onClose={() => setShowComplaint(false)} />
      <AppRatingModal visible={showAppRating} onClose={() => setShowAppRating(false)} />
      <PrivacyPolicyModal visible={showPrivacyPolicy} onClose={() => setShowPrivacyPolicy(false)} />
      <AdminQuickModal visible={showAdmin} onClose={() => setShowAdmin(false)} />
    </View>
  );
}

function StatItem({ label, value }: { label: string; value: string }) {
  return (
    <View style={statStyles.item}>
      <Text style={statStyles.value}>{value}</Text>
      <Text style={statStyles.label}>{label}</Text>
    </View>
  );
}

const statStyles = StyleSheet.create({
  item: { flex: 1, alignItems: 'center' },
  value: { color: '#fff', fontSize: 18, fontFamily: 'Inter_700Bold' },
  label: { color: 'rgba(255,255,255,0.7)', fontSize: 11, fontFamily: 'Inter_400Regular' },
});

function InfoRow({ icon, label, value }: { icon: string; label: string; value: string }) {
  const colors = useColors();
  return (
    <View style={infoStyles.row}>
      <Feather name={icon as any} size={15} color={colors.primary} />
      <Text style={[infoStyles.label, { color: colors.mutedForeground }]}>{label}</Text>
      <Text style={[infoStyles.value, { color: colors.foreground }]}>{value}</Text>
    </View>
  );
}

const infoStyles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 8, borderTopWidth: 0.5, borderTopColor: 'rgba(0,0,0,0.05)' },
  label: { flex: 1, fontSize: 13, fontFamily: 'Inter_400Regular' },
  value: { fontSize: 13, fontFamily: 'Inter_500Medium', maxWidth: '55%', textAlign: 'right' },
});

const styles = StyleSheet.create({
  container: { flex: 1 },
  header: { padding: 20, paddingBottom: 24 },
  avatarRow: { flexDirection: 'row', alignItems: 'center', gap: 14, marginBottom: 16 },
  avatar: { width: 64, height: 64, borderRadius: 32, alignItems: 'center', justifyContent: 'center' },
  avatarText: { color: '#fff', fontSize: 24, fontFamily: 'Inter_700Bold' },
  name: { color: '#fff', fontSize: 20, fontFamily: 'Inter_700Bold' },
  ratingOverview: { flexDirection: 'row', gap: 16, marginBottom: 10 },
  ratingBig: { alignItems: 'center', justifyContent: 'center', minWidth: 70 },
  ratingNumber: { fontSize: 36, fontFamily: 'Inter_700Bold', lineHeight: 40 },
  ratingStars: { fontSize: 14, lineHeight: 20 },
  ratingCount: { fontSize: 11, fontFamily: 'Inter_400Regular' },
  ratingBars: { flex: 1, gap: 4, justifyContent: 'center' },
  barRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  barLabel: { width: 28, fontSize: 11, fontFamily: 'Inter_400Regular', textAlign: 'right' },
  barTrack: { flex: 1, height: 6, borderRadius: 3, overflow: 'hidden' },
  barFill: { height: '100%', borderRadius: 3 },
  barCount: { width: 18, fontSize: 11, fontFamily: 'Inter_400Regular', textAlign: 'center' },
  reviewItem: { paddingTop: 10, marginTop: 8, borderTopWidth: 0.5 },
  reviewHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  reviewFrom: { fontSize: 13, fontFamily: 'Inter_500Medium' },
  reviewStars: { fontSize: 12 },
  reviewComment: { fontSize: 12, fontFamily: 'Inter_400Regular', marginTop: 3, lineHeight: 18 },
  appRateBtn: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 14, borderRadius: 14, borderWidth: 1.5, marginBottom: 10 },
  appRateEmoji: { fontSize: 22 },
  appRateBtnTitle: { fontSize: 14, fontFamily: 'Inter_700Bold' },
  appRateBtnSub: { fontSize: 12, fontFamily: 'Inter_400Regular', marginTop: 2 },
  role: { color: 'rgba(255,255,255,0.7)', fontSize: 13, fontFamily: 'Inter_400Regular' },
  verifyBadge: { flexDirection: 'row', alignItems: 'center', gap: 4, marginTop: 4 },
  verifyText: { fontSize: 11, fontFamily: 'Inter_500Medium' },
  statsRow: { flexDirection: 'row', justifyContent: 'space-around' },
  body: { padding: 16 },
  section: { borderRadius: 14, padding: 16, marginBottom: 12, borderWidth: 1 },
  sectionTitle: { fontSize: 13, fontFamily: 'Inter_700Bold', marginBottom: 10, textTransform: 'uppercase', letterSpacing: 0.5 },
  commNote: { fontSize: 12, fontFamily: 'Inter_400Regular', marginTop: 8 },
  policyText: { fontSize: 13, fontFamily: 'Inter_400Regular', lineHeight: 22 },
  careCard: { borderRadius: 14, borderWidth: 1.5, padding: 14, marginBottom: 12, gap: 8 },
  careHeader: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  careTitle: { fontSize: 13, fontFamily: 'Inter_700Bold', marginBottom: 2 },
  careSub: { fontSize: 12, fontFamily: 'Inter_400Regular' },
  careNumBtn: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 10, paddingHorizontal: 14, borderRadius: 10 },
  careNumText: { color: '#fff', fontSize: 15, fontFamily: 'Inter_700Bold', letterSpacing: 1 },
  careTiming: { fontSize: 11, fontFamily: 'Inter_400Regular', textAlign: 'center', marginTop: 2 },
  complaintBtn: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 10, paddingVertical: 14, borderRadius: 12, borderWidth: 1.5, marginBottom: 10 },
  complaintBtnText: { fontSize: 15, fontFamily: 'Inter_600SemiBold' },
  updateBtn: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 10, paddingVertical: 14, borderRadius: 12, borderWidth: 1.5, marginBottom: 10 },
  updateBtnText: { fontSize: 15, fontFamily: 'Inter_600SemiBold' },
  adminBtn: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, paddingVertical: 13, borderRadius: 12, marginBottom: 10 },
  adminBtnText: { color: '#fff', fontSize: 14, fontFamily: 'Inter_600SemiBold' },
  logoutBtn: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 10, paddingVertical: 14, borderRadius: 12, borderWidth: 1.5, marginBottom: 20 },
  logoutText: { fontSize: 15, fontFamily: 'Inter_600SemiBold' },
});
