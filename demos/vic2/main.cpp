// Dedicated HiFi VIC-II Engine: a native 3D C64 show using the shared GPU
// renderer with the VIC-II/PAL display layer enabled by default.
#include "Engine.hpp"
#include "PulseGridGeometry.hpp"
#include <algorithm>
#include <cmath>
#include <memory>

namespace {
class Vic2Hifi final : public de::Demo {
public:
  de::Config config() const override {
    de::Config c;
    c.title = "HiFi VIC-II Engine";
    c.version = "1.0";
    c.binaryName = "vic2_hifi";
    c.defaultBpm = 138.0;
    c.logoShow = false;
    c.c64Layer = true;
    c.fxAmount = .12f;
    return c;
  }

  std::string usage() const override {
    return "  X               Toggle the VIC-II/PAL CRT layer\n"
           "  Left/Right      Change 3D camera orbit\n"
           "  C               Capture a PNG frame\n";
  }

  bool update(const de::FrameInfo& f, const de::Input& input, de::Frame& out) override {
    if (input.pressed(de::Key::Left)) orbit_ -= .12f;
    if (input.pressed(de::Key::Right)) orbit_ += .12f;

    // The model's vertices advance at the PAL field cadence. Keep one immutable
    // mesh per field and let the engine reuse its GPU buffer between updates.
    const uint64_t field = uint64_t(std::floor(std::max(0.0, f.effectTime) * 50.0));
    if (!mesh_ || field != field_) {
      mesh_ = std::make_shared<Mesh3>(geo::c64PulseGrid(float(field) / 50.f));
      field_ = field;
    }
    out.retainedMesh = mesh_;
    out.revision = field_ + 1;
    out.sceneIndex = 74;
    out.scale = 1.47f;
    out.lineWidth = 2.75f;
    out.fxAmount = .12f;
    out.wireStyle = 3;
    out.travelers = false;

    // Keep the raster floor level while the reactor slowly turns under its own
    // internal motion and the user's small orbit adjustments.
    const float yaw = float(f.effectTime) * .17f + orbit_;
    const float pitch = .22f * std::sin(float(f.effectTime) * .09f);
    const float cy = std::cos(yaw), sy = std::sin(yaw), cp = std::cos(pitch), sp = std::sin(pitch);
    const float inverse[9] = {cy, 0, -sy, sp * sy, cp, sp * cy, cp * sy, -sp, cp * cy};
    std::copy(inverse, inverse + 9, out.modelTransform);
    out.ticker = "HI-FI VIC-II  /  3D REACTOR  /  PAL 50Hz  /  320x200  /  X: CRT LAYER";
    return true;
  }

private:
  std::shared_ptr<const Mesh3> mesh_;
  uint64_t field_ = ~uint64_t(0);
  float orbit_ = 0.f;
};
} // namespace

int main(int argc, char** argv) {
  Vic2Hifi demo;
  return de::run(demo, argc, argv);
}
