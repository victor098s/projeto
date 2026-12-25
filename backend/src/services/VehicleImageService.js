export class VehicleImageService {
  constructor(dataRoot) {
    this.root = dataRoot;
  }
  async search(_make, _model, _year) {
    return {
      available: false,
      reason: "Provedor de catálogo ainda não configurado",
    };
  }
}
