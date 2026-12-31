package com.fewpercents.clinicmate

import android.os.Bundle
import com.facebook.react.ReactActivity
import com.facebook.react.ReactActivityDelegate
import com.facebook.react.defaults.DefaultReactActivityDelegate
import com.fewpercents.clinicmate.call.CallCenter

/** The pages, in React Native. */
class MainActivity : ReactActivity() {
  override fun getMainComponentName(): String = "ClinicMate"

  override fun createReactActivityDelegate(): ReactActivityDelegate =
      DefaultReactActivityDelegate(this, mainComponentName)

  // The screens library draws the pages again by itself
  override fun onCreate(savedInstanceState: Bundle?) = super.onCreate(null)

  override fun onStart() {
    super.onStart()
    visible = true
  }

  override fun onResume() {
    super.onResume()
    CallCenter.restore()
  }

  override fun onStop() {
    visible = false
    CallCenter.hidden()
    super.onStop()
  }

  companion object {
    var visible = false
      private set
  }
}
