export const uploadedImagePattern = /^\/v1\/hotel-images\/([a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12})$/;
export const imageUrl = (id: string) => `/v1/hotel-images/${id}`;
