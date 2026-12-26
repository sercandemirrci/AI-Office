// Kullanıcıya gösterilebilen hata. Başka modüle bağlı değildir, bu yüzden her katman kullanabilir.
export class OfficeError extends Error {
  readonly statusCode: number;
  constructor(statusCode: number, message: string) {
    super(message);
    this.statusCode = statusCode;
  }
}
