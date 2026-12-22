/** Bỏ khoảng trắng, dấu chấm, gạch ngang, ngoặc khách hay gõ trong số điện thoại */
export const normalizePhone = (raw: string) => raw.replace(/[\s.\-()]/g, "");

/** SĐT di động Việt Nam: 0 hoặc +84, theo sau là 9 chữ số không bắt đầu bằng 0 (dùng chung cho mọi form khách và nhân sự) */
export const isValidPhone = (raw: string) => /^(0|\+84)[1-9]\d{8}$/.test(normalizePhone(raw));

export const PHONE_HINT = "bắt đầu bằng 0 hoặc +84, theo sau là 9 chữ số";
