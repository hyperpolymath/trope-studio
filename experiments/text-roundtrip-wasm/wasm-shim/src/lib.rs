// SPDX-FileCopyrightText: 2026 Jonathan D.A. Jewell (hyperpolymath) <j.d.a.jewell@open.ac.uk>
// SPDX-License-Identifier: MPL-2.0
// Thin C-ABI shim over the unmodified tropecheck_rs library. Output strings are
// byte-identical to the CLI's stdout (src/rust/src/main.rs), minus the newline.
use tropecheck_rs::{check, dec_doc, parse_json};

static mut OUT: Vec<u8> = Vec::new();

#[no_mangle]
pub extern "C" fn alloc(len: usize) -> *mut u8 {
    let mut v: Vec<u8> = Vec::with_capacity(len);
    let p = v.as_mut_ptr();
    std::mem::forget(v);
    p
}

/// Free a buffer that `alloc` returned.
///
/// # Safety
///
/// `p` must come from `alloc(cap)` with this same `cap`, and must not be used or freed again.
#[no_mangle]
pub unsafe extern "C" fn dealloc(p: *mut u8, cap: usize) {
    // SAFETY: the caller's contract above is exactly `Vec::from_raw_parts`'s, with length 0.
    unsafe { drop(Vec::from_raw_parts(p, 0, cap)) }
}

fn run(src: &str) -> String {
    let j = match parse_json(src) {
        Ok(j) => j,
        Err(e) => return format!("validation-fault\tparse: {e}"),
    };
    let doc = match dec_doc(&j) {
        Ok(d) => d,
        Err(e) => return format!("validation-fault\t{e}"),
    };
    match check(&doc) {
        (v, None) if v == "p-sufficient" => "p-sufficient".to_string(),
        (_, Some((e, c))) => format!("p-insufficient\twitness={e}\tcoord={c}"),
        (_, None) => "p-insufficient\t(no witness)".to_string(),
    }
}

/// Check the IR JSON at (ptr,len). Returns the byte length of the result; fetch with result_ptr().
///
/// # Safety
///
/// `ptr` must be valid for reads of `len` bytes (for example a buffer from `alloc(len)` that the
/// host has filled), and the bytes must not change during the call.
#[no_mangle]
pub unsafe extern "C" fn check_json(ptr: *const u8, len: usize) -> usize {
    // SAFETY: guaranteed by the caller's contract above.
    let bytes = unsafe { std::slice::from_raw_parts(ptr, len) };
    let out = match std::str::from_utf8(bytes) {
        Ok(s) => run(s),
        Err(_) => "validation-fault\tparse: invalid utf-8".to_string(),
    };
    unsafe {
        let o = &mut *std::ptr::addr_of_mut!(OUT);
        *o = out.into_bytes();
        o.len()
    }
}

#[no_mangle]
pub extern "C" fn result_ptr() -> *const u8 {
    unsafe { (*std::ptr::addr_of!(OUT)).as_ptr() }
}
