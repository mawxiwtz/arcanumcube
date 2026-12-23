;; One 256-channel input and one 256x256 tap. Addresses are bytes.
;; Match JS by rounding only after the double precision multiply and add.
(module
  (import "env" "memory" (memory 1))
  (func (export "tap") (param $src i32) (param $weights i32) (param $dst i32)
    (local $end i32) (local $i i32) (local $x v128)
    (local.set $end (i32.add (local.get $src) (i32.const 1024)))
    (loop $channel
      (if (f32.ne (f32.load (local.get $src)) (f32.const 0))
        (then
          (local.set $x (f64x2.splat (f64.promote_f32 (f32.load (local.get $src)))))
          (local.set $i (i32.const 0))
          (loop $outputs
            (v128.store64_lane 0 (i32.add (local.get $dst) (local.get $i))
              (f32x4.demote_f64x2_zero
                (f64x2.add
                  (f64x2.promote_low_f32x4 (v128.load64_zero (i32.add (local.get $dst) (local.get $i))))
                  (f64x2.mul (local.get $x)
                    (f64x2.promote_low_f32x4 (v128.load64_zero (i32.add (local.get $weights) (local.get $i))))))))
            (local.set $i (i32.add (local.get $i) (i32.const 8)))
            (br_if $outputs (i32.lt_u (local.get $i) (i32.const 1024))))))
      (local.set $weights (i32.add (local.get $weights) (i32.const 1024)))
      (local.set $src (i32.add (local.get $src) (i32.const 4)))
      (br_if $channel (i32.lt_u (local.get $src) (local.get $end))))))
