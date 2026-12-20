import { useEffect, useState } from 'react';
import mobileAds, { TestIds, NativeAd } from 'react-native-google-mobile-ads';

declare const __DEV__: boolean;

const NATIVE_AD_UNIT_ID = __DEV__
  ? TestIds.NATIVE
  : 'ca-app-pub-5294817198556654/5184776354';

export function useNativeAd() {
  const [ad, setAd] = useState<NativeAd | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let disposed = false;

    (async () => {
      try {
        await mobileAds().initialize();
        if (disposed) return;

        const loadedAd = await NativeAd.createForAdRequest(NATIVE_AD_UNIT_ID, {
          requestNonPersonalizedAdsOnly: false,
        });
        if (disposed) {
          loadedAd.destroy();
          return;
        }
        setAd(loadedAd);
      } catch (e) {
        if (!disposed) setError(String(e));
      }
    })();

    return () => {
      disposed = true;
    };
  }, []);

  return { ad, error };
}
