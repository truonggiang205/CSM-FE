/** Khoảng cách đường chim bay (km) theo công thức Haversine, cùng cách tính với Backend. */
export function distanceKm(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const rad = (deg: number) => (deg * Math.PI) / 180;
  const a =
    Math.sin(rad(lat2 - lat1) / 2) ** 2 +
    Math.cos(rad(lat1)) * Math.cos(rad(lat2)) * Math.sin(rad(lng2 - lng1) / 2) ** 2;
  return 6371 * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

export function formatDistance(km: number): string {
  if (km < 1) return `${Math.max(10, Math.round((km * 1000) / 10) * 10)} m`;
  return `${km.toLocaleString("vi-VN", { maximumFractionDigits: 1 })} km`;
}

function requestPosition(options: PositionOptions): Promise<GeolocationPosition> {
  return new Promise((resolve, reject) => navigator.geolocation.getCurrentPosition(resolve, reject, options));
}

/** Lấy vị trí hiện tại: thử GPS chính xác trước, không được thì dùng vị trí theo mạng/Wi-Fi. */
export async function getCurrentPosition(): Promise<GeolocationPosition> {
  try {
    return await requestPosition({ enableHighAccuracy: true, timeout: 8000, maximumAge: 60_000 });
  } catch (err) {
    if ((err as GeolocationPositionError)?.code === 1) throw err;
    return requestPosition({ enableHighAccuracy: false, timeout: 8000, maximumAge: 300_000 });
  }
}

export function getLocationErrorMessage(err: unknown): string {
  switch ((err as GeolocationPositionError)?.code) {
    case 1:
      return "Bạn đang chặn quyền vị trí. Hãy bấm biểu tượng bên trái thanh địa chỉ, cho phép Vị trí rồi thử lại, hoặc tự chọn chi nhánh bên dưới.";
    case 3:
      return "Lấy vị trí quá lâu. Hãy thử lại hoặc tự chọn chi nhánh bên dưới.";
    default:
      return "Chưa lấy được vị trí. Hãy bật định vị trên thiết bị rồi thử lại, hoặc tự chọn chi nhánh bên dưới.";
  }
}
