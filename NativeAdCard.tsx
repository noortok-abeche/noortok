import { memo } from 'react';
import { View, Text, Image, StyleSheet } from 'react-native';
import { NativeAsset, NativeAssetType, NativeAdView } from 'react-native-google-mobile-ads';
import { useNativeAd } from '@/hooks/useNativeAd';
import { AdBadge } from './AdBadge';

export const NativeAdCard = memo(function NativeAdCard() {
  const { ad, error } = useNativeAd();

  if (error || !ad) {
    return <View style={styles.placeholder} />;
  }

  return (
    <NativeAdView nativeAd={ad} style={styles.adView}>
      <View style={styles.header}>
        <AdBadge />
        {ad.icon ? (
          <Image source={{ uri: ad.icon.url }} style={styles.icon} />
        ) : null}
        <View style={styles.advertiser}>
          <Text style={styles.advertiserName}>{ad.advertiser ?? ''}</Text>
          <Text style={styles.sponsored}>إعلان</Text>
        </View>
      </View>

      {ad.images && ad.images.length > 0 ? (
        <Image source={{ uri: ad.images[0].url }} style={styles.image} />
      ) : null}

      <View style={styles.body}>
        <Text style={styles.headline}>{ad.headline}</Text>
        <Text style={styles.bodyText} numberOfLines={2}>{ad.body}</Text>
      </View>

      <View style={styles.footer}>
        <View style={styles.cta}>
          <Text style={styles.ctaText}>{ad.callToAction}</Text>
        </View>
      </View>

      {/* Hidden asset bindings so the SDK registers impressions/clicks */}
      <View style={styles.hiddenAssets}>
        <NativeAsset assetType={NativeAssetType.HEADLINE}>
          <Text>{ad.headline}</Text>
        </NativeAsset>
        <NativeAsset assetType={NativeAssetType.BODY}>
          <Text>{ad.body}</Text>
        </NativeAsset>
        <NativeAsset assetType={NativeAssetType.ICON}>
          <Text>icon</Text>
        </NativeAsset>
        <NativeAsset assetType={NativeAssetType.IMAGE}>
          <Text>image</Text>
        </NativeAsset>
        <NativeAsset assetType={NativeAssetType.CALL_TO_ACTION}>
          <Text>{ad.callToAction}</Text>
        </NativeAsset>
        <NativeAsset assetType={NativeAssetType.ADVERTISER}>
          <Text>{ad.advertiser ?? ''}</Text>
        </NativeAsset>
      </View>
    </NativeAdView>
  );
});

const styles = StyleSheet.create({
  placeholder: { height: 1 },
  adView: {
    backgroundColor: '#0d0d0d',
    marginHorizontal: 8,
    marginVertical: 12,
    borderRadius: 16,
    overflow: 'hidden',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(255,255,255,0.08)',
  },
  header: { flexDirection: 'row', alignItems: 'center', padding: 10, gap: 8 },
  icon: { width: 28, height: 28, borderRadius: 6 },
  advertiser: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 6 },
  advertiserName: { color: '#fff', fontSize: 13, fontWeight: '700' },
  sponsored: { color: '#999', fontSize: 11, fontWeight: '600' },
  image: { width: '100%', height: 200, resizeMode: 'cover' },
  body: { padding: 12, gap: 4 },
  headline: { color: '#fff', fontSize: 15, fontWeight: '800' },
  bodyText: { color: '#ccc', fontSize: 13, lineHeight: 18 },
  footer: { paddingHorizontal: 12, paddingBottom: 14, paddingTop: 4 },
  cta: {
    backgroundColor: '#FF7A00',
    paddingVertical: 10,
    paddingHorizontal: 18,
    borderRadius: 24,
    alignSelf: 'flex-start',
  },
  ctaText: { color: '#000', fontSize: 14, fontWeight: '800' },
  hiddenAssets: { position: 'absolute', opacity: 0, width: 1, height: 1 },
});
