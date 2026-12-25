package com.gotaungoo.gotaungoo_mobile

import android.Manifest
import android.content.Context
import android.content.pm.PackageManager
import android.hardware.Sensor
import android.hardware.SensorEvent
import android.hardware.SensorEventListener
import android.hardware.SensorManager
import android.location.Location
import android.location.LocationListener
import android.location.LocationManager
import android.os.Build
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.os.VibrationEffect
import android.os.Vibrator
import android.os.VibratorManager
import androidx.core.app.ActivityCompat
import androidx.core.content.ContextCompat
import io.flutter.embedding.android.FlutterActivity
import io.flutter.embedding.engine.FlutterEngine
import io.flutter.plugin.common.EventChannel
import io.flutter.plugin.common.MethodChannel
import kotlin.math.sqrt

class MainActivity : FlutterActivity() {
    private val locationChannel = "com.gotaungoo/location"
    private val sensorChannel = "com.gotaungoo/accident_sensor"
    private val reqCodeLocation = 7001
    private var pendingResult: MethodChannel.Result? = null

    private var sensorManager: SensorManager? = null
    private var sensorListener: SensorEventListener? = null

    override fun configureFlutterEngine(flutterEngine: FlutterEngine) {
        super.configureFlutterEngine(flutterEngine)

        MethodChannel(flutterEngine.dartExecutor.binaryMessenger, locationChannel)
            .setMethodCallHandler { call, result ->
                if (call.method == "getCurrentLocation") {
                    handleGetLocation(result)
                } else if (call.method == "vibrateAlert") {
                    triggerEmergencyVibration()
                    result.success(true)
                } else {
                    result.notImplemented()
                }
            }

        EventChannel(flutterEngine.dartExecutor.binaryMessenger, sensorChannel)
            .setStreamHandler(object : EventChannel.StreamHandler {
                override fun onListen(arguments: Any?, events: EventChannel.EventSink?) {
                    startAccidentSensors(events)
                }

                override fun onCancel(arguments: Any?) {
                    stopAccidentSensors()
                }
            })
    }

    private fun startAccidentSensors(events: EventChannel.EventSink?) {
        stopAccidentSensors()
        val sm = getSystemService(Context.SENSOR_SERVICE) as SensorManager
        sensorManager = sm
        val accel = sm.getDefaultSensor(Sensor.TYPE_ACCELEROMETER)
        val gyro = sm.getDefaultSensor(Sensor.TYPE_GYROSCOPE)

        var lastTriggerMs = 0L
        var lastGForce = 1.0
        var lastRotationDeg = 0.0
        val mainHandler = Handler(Looper.getMainLooper())

        val listener = object : SensorEventListener {
            override fun onSensorChanged(event: SensorEvent) {
                val now = System.currentTimeMillis()
                if (event.sensor.type == Sensor.TYPE_ACCELEROMETER) {
                    val ax = event.values[0].toDouble()
                    val ay = event.values[1].toDouble()
                    val az = event.values[2].toDouble()
                    lastGForce = sqrt(ax * ax + ay * ay + az * az) / 9.81
                } else if (event.sensor.type == Sensor.TYPE_GYROSCOPE) {
                    val gx = event.values[0].toDouble()
                    val gy = event.values[1].toDouble()
                    val gz = event.values[2].toDouble()
                    val radPerSec = sqrt(gx * gx + gy * gy + gz * gz)
                    lastRotationDeg = radPerSec * 57.2958
                }

                // Trigger on sudden impact (> 2.8G) OR violent rotational flip (> 360 deg/s)
                if ((lastGForce >= 2.8 || lastRotationDeg >= 360.0) && (now - lastTriggerMs > 10_000L)) {
                    lastTriggerMs = now
                    triggerEmergencyVibration()
                    val payload = mapOf(
                        "g_force" to String.format("%.2f", lastGForce).toDouble(),
                        "tilt_deg" to String.format("%.1f", lastRotationDeg).toDouble()
                    )
                    mainHandler.post {
                        events?.success(payload)
                    }
                }
            }

            override fun onAccuracyChanged(sensor: Sensor?, accuracy: Int) {}
        }

        sensorListener = listener
        if (accel != null) sm.registerListener(listener, accel, SensorManager.SENSOR_DELAY_NORMAL)
        if (gyro != null) sm.registerListener(listener, gyro, SensorManager.SENSOR_DELAY_NORMAL)
    }

    @Suppress("DEPRECATION")
    private fun triggerEmergencyVibration() {
        try {
            val pattern = longArrayOf(0, 350, 150, 350, 150, 500)
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
                val vm = getSystemService(Context.VIBRATOR_MANAGER_SERVICE) as VibratorManager
                vm.defaultVibrator.vibrate(VibrationEffect.createWaveform(pattern, -1))
            } else {
                val v = getSystemService(Context.VIBRATOR_SERVICE) as Vibrator
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                    v.vibrate(VibrationEffect.createWaveform(pattern, -1))
                } else {
                    v.vibrate(pattern, -1)
                }
            }
        } catch (_: Exception) {}
    }

    private fun stopAccidentSensors() {
        val sm = sensorManager
        val listener = sensorListener
        if (sm != null && listener != null) {
            sm.unregisterListener(listener)
        }
        sensorListener = null
    }

    override fun onDestroy() {
        stopAccidentSensors()
        super.onDestroy()
    }

    private fun handleGetLocation(result: MethodChannel.Result) {
        val fineGranted = ContextCompat.checkSelfPermission(
            this, Manifest.permission.ACCESS_FINE_LOCATION
        ) == PackageManager.PERMISSION_GRANTED
        val coarseGranted = ContextCompat.checkSelfPermission(
            this, Manifest.permission.ACCESS_COARSE_LOCATION
        ) == PackageManager.PERMISSION_GRANTED

        if (!fineGranted && !coarseGranted) {
            pendingResult = result
            ActivityCompat.requestPermissions(
                this,
                arrayOf(
                    Manifest.permission.ACCESS_FINE_LOCATION,
                    Manifest.permission.ACCESS_COARSE_LOCATION
                ),
                reqCodeLocation
            )
            return
        }
        fetchLocation(result)
    }

    override fun onRequestPermissionsResult(
        requestCode: Int,
        permissions: Array<out String>,
        grantResults: IntArray
    ) {
        super.onRequestPermissionsResult(requestCode, permissions, grantResults)
        if (requestCode == reqCodeLocation) {
            val res = pendingResult
            pendingResult = null
            if (res == null) return
            val granted = grantResults.any { it == PackageManager.PERMISSION_GRANTED }
            if (granted) {
                fetchLocation(res)
            } else {
                res.error("PERMISSION_DENIED", "Location permission denied", null)
            }
        }
    }

    @Suppress("MissingPermission")
    private fun fetchLocation(result: MethodChannel.Result) {
        val lm = getSystemService(Context.LOCATION_SERVICE) as LocationManager
        val providers = listOf(LocationManager.GPS_PROVIDER, LocationManager.NETWORK_PROVIDER)
        var bestLast: Location? = null
        for (p in providers) {
            try {
                if (lm.isProviderEnabled(p)) {
                    val loc = lm.getLastKnownLocation(p)
                    if (loc != null && (bestLast == null || loc.time > bestLast.time)) {
                        bestLast = loc
                    }
                }
            } catch (_: Exception) {}
        }

        if (bestLast != null && (System.currentTimeMillis() - bestLast.time) < 120_000) {
            result.success(mapOf("lat" to bestLast.latitude, "lng" to bestLast.longitude))
            return
        }

        val activeProvider = providers.firstOrNull {
            try { lm.isProviderEnabled(it) } catch (_: Exception) { false }
        }
        if (activeProvider == null) {
            if (bestLast != null) {
                result.success(mapOf("lat" to bestLast.latitude, "lng" to bestLast.longitude))
            } else {
                result.error("GPS_OFF", "Please turn on device Location (GPS).", null)
            }
            return
        }

        var replied = false
        val handler = Handler(Looper.getMainLooper())
        val listener = object : LocationListener {
            override fun onLocationChanged(location: Location) {
                if (!replied) {
                    replied = true
                    lm.removeUpdates(this)
                    result.success(mapOf("lat" to location.latitude, "lng" to location.longitude))
                }
            }
            @Deprecated("Deprecated in Android API")
            override fun onStatusChanged(provider: String?, status: Int, extras: Bundle?) {}
            override fun onProviderEnabled(provider: String) {}
            override fun onProviderDisabled(provider: String) {}
        }

        try {
            lm.requestLocationUpdates(activeProvider, 0L, 0f, listener, Looper.getMainLooper())
        } catch (_: Exception) {
            if (bestLast != null) {
                replied = true
                result.success(mapOf("lat" to bestLast.latitude, "lng" to bestLast.longitude))
            } else {
                replied = true
                result.error("GPS_ERROR", "Unable to read GPS.", null)
            }
            return
        }

        handler.postDelayed({
            if (!replied) {
                replied = true
                try { lm.removeUpdates(listener) } catch (_: Exception) {}
                if (bestLast != null) {
                    result.success(mapOf("lat" to bestLast.latitude, "lng" to bestLast.longitude))
                } else {
                    result.error("TIMEOUT", "GPS signal timed out.", null)
                }
            }
        }, 8000)
    }
}
