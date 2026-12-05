type SizeLike = { width: number; height: number };
type PosLike = { x: number; y: number };

export class LogicalSize {
  type = "Logical";
  width: number;
  height: number;
  constructor(width: number | SizeLike, height?: number) {
    if (typeof width === "object") {
      this.width = width.width;
      this.height = width.height;
    } else {
      this.width = width;
      this.height = height ?? 0;
    }
  }
  toPhysical(scaleFactor: number): PhysicalSize {
    return new PhysicalSize(this.width * scaleFactor, this.height * scaleFactor);
  }
}

export class PhysicalSize {
  type = "Physical";
  width: number;
  height: number;
  constructor(width: number | SizeLike, height?: number) {
    if (typeof width === "object") {
      this.width = width.width;
      this.height = width.height;
    } else {
      this.width = width;
      this.height = height ?? 0;
    }
  }
  toLogical(scaleFactor: number): LogicalSize {
    return new LogicalSize(this.width / scaleFactor, this.height / scaleFactor);
  }
}

export class LogicalPosition {
  type = "Logical";
  x: number;
  y: number;
  constructor(x: number | PosLike, y?: number) {
    if (typeof x === "object") {
      this.x = x.x;
      this.y = x.y;
    } else {
      this.x = x;
      this.y = y ?? 0;
    }
  }
  toPhysical(scaleFactor: number): PhysicalPosition {
    return new PhysicalPosition(this.x * scaleFactor, this.y * scaleFactor);
  }
}

export class PhysicalPosition {
  type = "Physical";
  x: number;
  y: number;
  constructor(x: number | PosLike, y?: number) {
    if (typeof x === "object") {
      this.x = x.x;
      this.y = x.y;
    } else {
      this.x = x;
      this.y = y ?? 0;
    }
  }
  toLogical(scaleFactor: number): LogicalPosition {
    return new LogicalPosition(this.x / scaleFactor, this.y / scaleFactor);
  }
}

export class Size {
  size: LogicalSize | PhysicalSize;
  constructor(size: LogicalSize | PhysicalSize) {
    this.size = size;
  }
  toLogical(scaleFactor: number): LogicalSize {
    return this.size instanceof LogicalSize ? this.size : this.size.toLogical(scaleFactor);
  }
  toPhysical(scaleFactor: number): PhysicalSize {
    return this.size instanceof PhysicalSize ? this.size : this.size.toPhysical(scaleFactor);
  }
}

export class Position {
  position: LogicalPosition | PhysicalPosition;
  constructor(position: LogicalPosition | PhysicalPosition) {
    this.position = position;
  }
  toLogical(scaleFactor: number): LogicalPosition {
    return this.position instanceof LogicalPosition ? this.position : this.position.toLogical(scaleFactor);
  }
  toPhysical(scaleFactor: number): PhysicalPosition {
    return this.position instanceof PhysicalPosition ? this.position : this.position.toPhysical(scaleFactor);
  }
}
