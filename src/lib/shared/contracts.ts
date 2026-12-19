export type Profile = {
  id: number;
  name: string;
  role: "father" | "mother" | "son" | "brother";
  avatarKey: string;
};

export type ApiResult<T> = { data: T } | { error: { code: string; message: string } };
